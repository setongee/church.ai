// Builds the files the Bible's on-device "search by meaning" runs from, into frontend/public/semantic/:
//   model.onnx   the small search model (all-MiniLM-L6-v2, 8-bit, Apache-2.0)          vocab.txt   its word list
//   ort-*        the WebAssembly engine that runs the model in the browser (onnxruntime-web, MIT)
//   bible.i8     one 384-number "meaning" per verse of the World English Bible (public domain), packed as 8-bit numbers
//   bible.keys   which verse each of those is (book, chapter, verse: three bytes each) - so it works for ANY installed Bible version
//   manifest.json what the device downloads and how to tell it is up to date
//
// Run it again only when the model, the engine or the Bible text changes. It needs a scratch folder that has the model and two npm
// packages (nothing is added to the app's own dependencies):
//
//   mkdir work && cd work && npm i onnxruntime-node onnxruntime-web
//   mkdir -p model/onnx && cd model
//   curl -L -o onnx/model_quantized.onnx https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/main/onnx/model_quantized.onnx
//   curl -L -o vocab.txt https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/main/vocab.txt
//   cd ../..  && node scripts/build-semantic-index.mjs --work /path/to/work
//
// The World English Bible must be installed on this machine (Present > Bibles > download "WEB").
import crypto from 'crypto';
import fs from 'fs';
import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, '..', '..', 'frontend', 'public', 'semantic');
const WEB = path.join(here, '..', 'data', 'bibles', 'parsed', 'web.json');
const DIM = 384;

const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i === -1 ? '' : process.argv[i + 1];
};
const work = arg('--work');
if (!work || !fs.existsSync(path.join(work, 'model', 'onnx', 'model_quantized.onnx'))) {
  console.error('Usage: node scripts/build-semantic-index.mjs --work <folder with model/ and node_modules/> (see the top of this file)');
  process.exit(1);
}
if (!fs.existsSync(WEB)) {
  console.error('The World English Bible isn’t installed here (backend/data/bibles/parsed/web.json). Download "WEB" on the Present screen first.');
  process.exit(1);
}

const ort = createRequire(path.join(work, 'x.js'))('onnxruntime-node');
const { makeTokenizer } = await import(path.join(OUT, 'tokenizer.js'));
const vocabText = fs.readFileSync(path.join(work, 'model', 'vocab.txt'), 'utf8');
const tok = makeTokenizer(vocabText);
const session = await ort.InferenceSession.create(path.join(work, 'model', 'onnx', 'model_quantized.onnx'), { executionProviders: ['cpu'], graphOptimizationLevel: 'all' });

// ---- the verses, in Bible order. The World English Bible says "Yahweh" where people type "the LORD", so it is read as that.
const bible = JSON.parse(fs.readFileSync(WEB, 'utf8'));
const verses = [];
const num = (a, b) => a - b;
for (const b of Object.keys(bible).map(Number).sort(num)) {
  for (const c of Object.keys(bible[b]).map(Number).sort(num)) {
    for (const [v, text] of bible[b][c]) {
      const verse = parseInt(v, 10);
      if (!(b < 256 && c < 256 && verse < 256 && verse >= 1)) continue;
      verses.push({ b, c, v: verse, text: String(text).replace(/\bYahweh\b/g, 'the LORD') });
    }
  }
}
console.log(`${verses.length} verses`);

async function embed(texts) {
  const encs = texts.map((t) => tok(t, 128));
  const L = Math.max(...encs.map((e) => e.length));
  const ids = new BigInt64Array(texts.length * L);
  const mask = new BigInt64Array(texts.length * L);
  encs.forEach((e, i) =>
    e.forEach((id, j) => {
      ids[i * L + j] = BigInt(id);
      mask[i * L + j] = 1n;
    })
  );
  const t = (data) => new ort.Tensor('int64', data, [texts.length, L]);
  const out = await session.run({ input_ids: t(ids), attention_mask: t(mask), token_type_ids: t(new BigInt64Array(texts.length * L)) });
  const h = out.last_hidden_state.data;
  return encs.map((e, i) => {
    const v = new Float32Array(DIM);
    for (let j = 0; j < e.length; j++) for (let d = 0; d < DIM; d++) v[d] += h[(i * L + j) * DIM + d];
    let n = 0;
    for (let d = 0; d < DIM; d++) {
      v[d] /= e.length;
      n += v[d] * v[d];
    }
    n = Math.sqrt(n) || 1;
    for (let d = 0; d < DIM; d++) v[d] /= n;
    return v;
  });
}

const order = verses.map((v, i) => [i, tok(v.text, 128).length]).sort((a, b) => a[1] - b[1]).map((x) => x[0]); // short ones together: less padding
const floats = new Float32Array(verses.length * DIM);
const started = Date.now();
for (let s = 0; s < order.length; s += 64) {
  const idx = order.slice(s, s + 64);
  const vs = await embed(idx.map((i) => verses[i].text));
  idx.forEach((i, k) => floats.set(vs[k], i * DIM));
  if (s % 8192 === 0) console.log(`  ${s}/${order.length}`);
}
console.log(`embedded in ${Math.round((Date.now() - started) / 1000)}s`);

// 8-bit: one scale for everything (the numbers are small and evenly spread; this changes no search result in the tests).
let max = 0;
for (const x of floats) max = Math.max(max, Math.abs(x));
const scale = max / 127;
const i8 = new Int8Array(floats.length);
for (let i = 0; i < floats.length; i++) i8[i] = Math.round(floats[i] / scale);
const keys = new Uint8Array(verses.length * 3);
verses.forEach((v, i) => keys.set([v.b, v.c, v.v], i * 3));

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'bible.i8'), Buffer.from(i8.buffer));
fs.writeFileSync(path.join(OUT, 'bible.keys'), Buffer.from(keys));
fs.copyFileSync(path.join(work, 'model', 'onnx', 'model_quantized.onnx'), path.join(OUT, 'model.onnx'));
fs.copyFileSync(path.join(work, 'model', 'vocab.txt'), path.join(OUT, 'vocab.txt'));
const dist = path.join(work, 'node_modules', 'onnxruntime-web', 'dist');
for (const f of ['ort.wasm.min.mjs', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) fs.copyFileSync(path.join(dist, f), path.join(OUT, f));

const files = ['model.onnx', 'vocab.txt', 'ort.wasm.min.mjs', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm', 'bible.i8', 'bible.keys', 'tokenizer.js'].map((name) => {
  const data = fs.readFileSync(path.join(OUT, name));
  return { name, bytes: data.length, sha: crypto.createHash('sha1').update(data).digest('hex').slice(0, 12) };
});
const version = crypto.createHash('sha1').update(files.map((f) => f.sha).join('')).digest('hex').slice(0, 10);
fs.writeFileSync(
  path.join(OUT, 'manifest.json'),
  JSON.stringify({ version, dim: DIM, scale, verses: verses.length, bible: 'World English Bible', model: 'all-MiniLM-L6-v2 (8-bit)', totalBytes: files.reduce((n, f) => n + f.bytes, 0), files }, null, 2)
);
console.log(`written to ${OUT}\n${files.map((f) => `  ${f.name.padEnd(30)} ${(f.bytes / 1e6).toFixed(2)} MB`).join('\n')}\nversion ${version}`);

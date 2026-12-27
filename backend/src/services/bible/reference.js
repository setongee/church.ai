// Reads a Bible reference the way people actually type it: "Daniel 3:2", "daniel 3 2", "dan 3 vs 2", "Dan. 3.2", "daniel3:2",
// "1 cor 13 4-7", "first john 3 16", "psalm one hundred and nineteen", "book of ruth 2", "go to romans 8 28 to 30", even a typo
// ("danile 3 2"). Returns { book, chapter, verses } (verses is null for a whole chapter) or null when the text isn't a reference.
//
// This file has no imports and is kept IDENTICAL in two places - the server (backend/src/services/bible/reference.js) and the copy of
// the Bible that lives on a device (frontend/src/lib/offline/bibleReference.js) - so a reference reads the same online and offline.
// Change one, change both (backend/scripts/check-reference-parser.js checks they match and runs the examples).
//
// makeReferenceParser({ names, aliases }): `names` = the 66 canonical book names in Bible order, `aliases` = Map of a normalised
// spelling ("1cor", "songofsolomon") to the book number (1-66).

const ORDINAL = { 1: '1', i: '1', first: '1', 2: '2', ii: '2', second: '2', 3: '3', iii: '3', third: '3' };
const CHAPTER_WORDS = new Set(['chapter', 'chapters', 'chap', 'chp', 'ch']);
const VERSE_WORDS = new Set(['verse', 'verses', 'ver', 'vs', 'vss', 'vv', 'v']);
const RANGE_WORDS = new Set(['to', 'through', 'thru', 'until', 'till']);
const LIST_WORDS = new Set(['and']);
const FILLER = new Set(['in', 'of', 'the', 'at', 'from', 'starting', 'starts', 'is']);
const SINGLE_CHAPTER = new Set([31, 57, 63, 64, 65]); // Obadiah, Philemon, 2 John, 3 John, Jude: "jude 5" means verse 5
const EXTRA_ALIASES = { actsoftheapostles: 44, revelationofjohn: 66, revelationofjesuschrist: 66, therevelation: 66, songsofsolomon: 22, ecclesiastesthepreacher: 21 };

// Ordinary words and names that sit one letter from a book's name: "mary 3 2" is not Mark.
const NOT_BOOKS = new Set(['mary', 'judy', 'jody', 'dana', 'joan', 'mack', 'amen', 'lord', 'love', 'jane', 'mara', 'ruthe']);

const NUMBER_WORDS = (() => {
  const m = new Map();
  'one two three four five six seven eight nine'.split(' ').forEach((w, i) => m.set(w, { v: i + 1, kind: 'ones' }));
  'ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ').forEach((w, i) => m.set(w, { v: i + 10, kind: 'teens' }));
  'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ').forEach((w, i) => m.set(w, { v: (i + 2) * 10, kind: 'tens' }));
  m.set('fourty', { v: 40, kind: 'tens' });
  m.set('hundred', { v: 100, kind: 'hundred' });
  return m;
})();

// "one hundred and nineteen" -> "119", "twenty three" -> "23"; "three two" stays two numbers.
function foldNumberWords(tokens) {
  const out = [];
  let cur = null;
  let last = '';
  const flush = () => {
    if (cur !== null) out.push(String(cur));
    cur = null;
    last = '';
  };
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const w = NUMBER_WORDS.get(t);
    if (t === 'and' && cur !== null && last === 'hundred' && NUMBER_WORDS.has(tokens[i + 1])) continue;
    if (!w) {
      flush();
      out.push(t);
      continue;
    }
    if (cur === null) {
      cur = w.v;
      last = w.kind;
    } else if (w.kind === 'hundred' && (last === 'ones' || last === 'teens')) {
      cur *= 100;
      last = 'hundred';
    } else if (last === 'hundred' && w.kind !== 'hundred') {
      cur += w.v;
      last = w.kind;
    } else if (last === 'tens' && w.kind === 'ones') {
      cur += w.v;
      last = 'done';
    } else {
      flush();
      cur = w.v;
      last = w.kind;
    }
  }
  flush();
  return out;
}

// Optimal-string-alignment distance (a swap of two neighbouring letters counts as one slip).
function distance(a, b) {
  if (a === b) return 0;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

export function makeReferenceParser({ names, aliases }) {
  const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
  const full = names.map(norm);
  const all = new Map(aliases);
  for (const [k, v] of Object.entries(EXTRA_ALIASES)) all.set(k, v);
  const fuzzyPool = [...all.entries()].filter(([k]) => k.length >= 4);

  // A written book name -> { book, fuzzy } or null (`fuzzy` = a misspelling was corrected; an abbreviation completed, like "deut", is not). The loose matches only apply when numbers follow: a bare word shouldn't become a book.
  function resolveBook(key, hasNumbers) {
    const exact = all.get(key);
    if (exact) return { book: exact, fuzzy: false };
    if (!hasNumbers || key.length < 3) return null;
    // "deuter", "phili", "ecclesi": the only book that starts that way.
    const starts = [...new Set(full.map((f, i) => (f.startsWith(key) ? i + 1 : 0)).filter(Boolean))];
    if (starts.length === 1) return { book: starts[0], fuzzy: false };
    if (starts.length > 1) return null;
    // A typo: one slip (two in a long name), and clearly the nearest one.
    if (key.length < 4 || NOT_BOOKS.has(key)) return null;
    const limit = key.length >= 7 ? 2 : 1;
    const best = new Map();
    for (const [k, book] of fuzzyPool) {
      if (Math.abs(k.length - key.length) > limit) continue;
      const dist = distance(key, k);
      if (dist <= limit && (best.get(book) ?? 9) > dist) best.set(book, dist);
    }
    if (!best.size) return null;
    const ranked = [...best.entries()].sort((a, b) => a[1] - b[1]);
    if (ranked.length > 1 && ranked[0][1] === ranked[1][1]) return null; // two equally likely books: don't guess
    return { book: ranked[0][0], fuzzy: true };
  }

  return function parseReference(input) {
    let s = String(input ?? '').toLowerCase();
    if (!s.trim() || s.length > 70) return null;
    s = s
      .replace(/[‐-―−]/g, '-')
      .replace(/&/g, ' and ')
      .replace(/^\s*(?:please\s+)?(?:go\s+to|turn\s+(?:with\s+me\s+)?to|open|read|show(?:\s+me)?|find|look\s+up|take\s+me\s+to)\s+/, '')
      .replace(/^\s*(?:the\s+)?book\s+of\s+/, '')
      .replace(/^\s*the\s+/, '');
    const tokens = s.match(/\d+|[a-z]+|[:\-,.;]/g);
    if (!tokens || !tokens.length) return null;

    // 1. the book: an optional "1"/"I"/"first", then the name's words up to the first number or "chapter"/"verse".
    let i = 0;
    let ord = '';
    if (ORDINAL[tokens[i]] && /^[a-z]+$/.test(tokens[i + 1] ?? '') && !CHAPTER_WORDS.has(tokens[i + 1]) && !VERSE_WORDS.has(tokens[i + 1])) {
      ord = ORDINAL[tokens[i]];
      i++;
      if (/^(st|nd|rd)$/.test(tokens[i]) && /^[a-z]+$/.test(tokens[i + 1] ?? '')) i++; // "1st john"
    } else if (/^\d+$/.test(tokens[i]) && /^(st|nd|rd)$/.test(tokens[i + 1] ?? '')) {
      return null;
    }
    const nameWords = [];
    while (i < tokens.length && /^[a-z]+$/.test(tokens[i]) && !CHAPTER_WORDS.has(tokens[i]) && !VERSE_WORDS.has(tokens[i]) && nameWords.length < 5) {
      // the book's name stops where the numbers (spelt out or not) begin
      if (nameWords.length && NUMBER_WORDS.has(tokens[i])) break;
      nameWords.push(tokens[i++]);
    }
    if (!nameWords.length) return null;

    // 2. what follows the name: chapter and verse numbers with their separators.
    const tail = foldNumberWords(tokens.slice(i));
    const hasNumbers = tail.some((t) => /^\d+$/.test(t));
    const found = resolveBook(ord + nameWords.join(''), hasNumbers) || (nameWords.length > 1 ? resolveBook(ord + nameWords.filter((w) => w !== 'the').join(''), hasNumbers) : null);
    if (!found) return null;
    const book = found.book;

    const items = []; // { n, op } where op is what came just before the number: '' (a space), ':', '-', ',', 'v' (the word "verse")
    let pending = '';
    for (const t of tail) {
      if (/^\d+$/.test(t)) {
        items.push({ n: parseInt(t, 10), op: pending });
        pending = '';
      } else if (t === ':' || t === '.') pending = ':';
      else if (t === '-' || RANGE_WORDS.has(t)) pending = '-';
      else if (t === ',' || t === ';' || LIST_WORDS.has(t)) pending = ',';
      else if (VERSE_WORDS.has(t)) pending = 'v';
      else if (CHAPTER_WORDS.has(t) || FILLER.has(t)) continue;
      else return null; // some other word: not a reference ("john 3 16 says")
    }
    if (items.length > 12) return null;
    if (items[0]) items[0].op = items[0].op === 'v' ? 'v' : ''; // "dan. 3" - a leading full stop is only an abbreviation dot
    const single = SINGLE_CHAPTER.has(book);

    // 3. which numbers are the chapter, which the verses.
    let chapter = 1;
    let verseItems = [];
    const verseAt = items.findIndex((x, k) => k > 0 && (x.op === ':' || x.op === 'v')); // the first verse number, when marked
    const verseFirst = items[0]?.op === 'v'; // "jude verse 5"
    if (!items.length) chapter = 1;
    else if (verseFirst) verseItems = items;
    else if (verseAt !== -1) {
      if (verseAt !== 1) return null; // "3 4 : 5" and the like
      chapter = items[0].n;
      verseItems = items.slice(1);
    } else if (items.length === 1) {
      if (single && items[0].n !== 1) verseItems = items; // "jude 5" is verse 5
      else chapter = items[0].n;
    } else if (single && items[0].n !== 1) verseItems = items; // "jude 5 8" is verses 5-8
    else {
      chapter = items[0].n;
      verseItems = items.slice(1);
    }
    if (!Number.isInteger(chapter) || chapter < 1 || chapter > 150) return null;

    // 4. the verses: "2", "2-5", "2,4,6", "2 5" (two numbers = a range).
    let verses = null;
    if (verseItems.length) {
      const segs = []; // [from, to]
      for (let k = 0; k < verseItems.length; k++) {
        const { n, op } = verseItems[k];
        if (op === ':' && k > 0) return null; // "3:16-4:2" (across chapters) isn't a plain reference
        if (op === '-' && segs.length) {
          const prev = segs[segs.length - 1];
          if (n < prev[0]) return null;
          prev[1] = n;
        } else segs.push([n, n]);
      }
      if (segs.some(([a]) => a < 1)) return null;
      // Written with spaces only ("john 3 16 18"): two verses mean a range.
      const spaced = verseItems.slice(1).every((x) => x.op === '' || x.op === 'v');
      if (segs.length === 2 && spaced && segs[0][1] === segs[0][0] && segs[1][1] === segs[1][0] && segs[1][0] > segs[0][0]) segs.splice(0, 2, [segs[0][0], segs[1][0]]);
      verses = [];
      for (const [a, b] of segs) for (let v = a; v <= Math.min(b, a + 200); v++) verses.push(v);
      verses = [...new Set(verses)];
      if (!verses.length) verses = null;
    }
    return { book, chapter, verses, ...(found.fuzzy ? { fuzzy: true } : {}) };
  };
}

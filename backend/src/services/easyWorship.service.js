import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { normalizeLyrics } from './songImport.service.js';
import { titleCase } from './titleCase.js';

// Songs from EasyWorship (6 / 7). Its library lives in two SQLite files in  ...\Easyworship\Default\v6.1\Databases\Data:
//   Songs.db      one row per song: title, author, copyright...
//   SongWords.db  the lyrics of each song as RTF (Songs.db's rowid = SongWords.db's song_id)
// In the RTF each lyric LINE is its own paragraph. An empty paragraph marked \sdslidemarker ends a slide (older songs just leave a blank
// paragraph), a paragraph marked \sdparawysiwghidden is a cue that is never shown ("[Intro]", "chorus"), and "Verse 1"/"Chorus" lines
// are the slide names. This turns all that into the Songs panel's own format: blank line between slides, "[Chorus]" naming a slide.

const SKIP_GROUPS = new Set(['fonttbl', 'colortbl', 'stylesheet', 'info', 'header', 'footer', 'pntext', 'pntxta', 'pntxtb', 'pict', 'object', 'listtable', 'listoverridetable', 'generator']);
const SYMBOLS = { endash: '–', emdash: '—', lquote: '‘', rquote: '’', ldblquote: '“', rdblquote: '”', bullet: '•', emspace: ' ', enspace: ' ', tab: ' ' };

const cp1252 = new TextDecoder('windows-1252');

// RTF -> [{ text, marker, hidden, level }], one per paragraph.
export function rtfParagraphs(rtf) {
  const s = String(rtf ?? '');
  const out = [];
  let cur = { text: '', marker: false, hidden: false, level: null };
  const flush = () => {
    out.push(cur);
    cur = { text: '', marker: false, hidden: false, level: null };
  };
  const stack = [];
  let skipping = 0; // > 0 while inside a group whose content is not text (font table, "{\*\sdasfactor 1}"...)
  let uc = 1; // how many characters follow a \uN escape as its fallback
  let skipChars = 0;
  const put = (t) => {
    if (!skipping) cur.text += t;
  };
  for (let i = 0; i < s.length; ) {
    const ch = s[i];
    if (ch === '{') {
      stack.push({ skipping, uc });
      i++;
      if (!skipping) {
        if (s.startsWith('\\*', i)) skipping = 1;
        else {
          const m = /^\\([a-z]+)/i.exec(s.slice(i, i + 24));
          if (m && SKIP_GROUPS.has(m[1].toLowerCase())) skipping = 1;
        }
      }
      continue;
    }
    if (ch === '}') {
      const top = stack.pop();
      if (top) {
        skipping = top.skipping;
        uc = top.uc;
      }
      i++;
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      i++;
      continue;
    }
    if (ch !== '\\') {
      if (skipChars > 0) skipChars--;
      else put(ch);
      i++;
      continue;
    }
    // a control sequence
    const next = s[i + 1];
    if (next === "'") {
      const hex = s.slice(i + 2, i + 4);
      if (skipChars > 0) skipChars--;
      else if (/^[0-9a-f]{2}$/i.test(hex)) put(cp1252.decode(Uint8Array.of(parseInt(hex, 16))));
      i += 4;
      continue;
    }
    if (next === '\\' || next === '{' || next === '}') {
      if (skipChars > 0) skipChars--;
      else put(next);
      i += 2;
      continue;
    }
    if (next === '~') {
      put(' ');
      i += 2;
      continue;
    }
    if (next === '_') {
      put('-');
      i += 2;
      continue;
    }
    if (next === '-' || next === '|' || next === ':' || next === '*') {
      i += 2;
      continue;
    }
    if (next === '\n' || next === '\r') {
      if (!skipping) flush();
      i += 2;
      continue;
    }
    const m = /^\\([a-zA-Z]+)(-?\d+)?[ ]?/.exec(s.slice(i, i + 40));
    if (!m) {
      i++;
      continue;
    }
    i += m[0].length;
    const word = m[1];
    const n = m[2] === undefined ? null : parseInt(m[2], 10);
    if (skipping) continue;
    switch (word) {
      case 'par':
      case 'sect':
      case 'page':
        flush();
        break;
      case 'line':
        put('\n');
        break;
      case 'pard':
        cur.marker = false;
        cur.hidden = false;
        cur.level = null;
        break;
      case 'sdslidemarker':
        cur.marker = true;
        break;
      case 'sdparawysiwghidden':
        cur.hidden = true;
        break;
      case 'sdlistlevel':
        cur.level = n;
        break;
      case 'uc':
        uc = n ?? 1;
        break;
      case 'u': {
        if (n !== null) {
          put(String.fromCodePoint(n < 0 ? n + 65536 : n));
          skipChars = uc;
        }
        break;
      }
      default:
        if (SYMBOLS[word]) put(SYMBOLS[word]);
    }
  }
  if (cur.text.trim() || cur.marker) flush();
  return out;
}

// A line that only names a section: "[Intro]", "Chorus", "verse 2", "Chorus (2x)", "[Outro x2]".
const WORDS = 'verse|chorus|pre-?chorus|bridge|intro|outro|tag|ending|refrain|interlude|hook|vamp|turnaround|instrumental|coda';
const LABELISH = new RegExp(`^\\[?\\s*((?:${WORDS})(?:\\s*\\d+)?(?:\\s*[(\\[]?\\s*(?:x\\s*\\d+|\\d+\\s*x)\\s*[)\\]]?)?)\\s*\\]?\\s*:?$`, 'i');
// Words EasyWorship users type as a slide name that say nothing ("song", "hymn"): left out.
const GENERIC = /^(song|hymn|hynm)\s*:?$/i;
const normalizeName = (x) => x.toLowerCase().replace(/[^a-z0-9]/g, '');

// The lyrics in the Songs panel's format. `title` is only used to drop a first line that repeats it.
export function lyricsFromRtf(rtf, title = '') {
  const lines = [];
  for (const p of rtfParagraphs(rtf)) {
    const t = p.text.replace(/[ \t\u00a0\u2003\u2002]+/g, ' ').replace(/ ?\n ?/g, '\n').trim();
    if (p.marker || !t) {
      lines.push('');
      continue;
    }
    const label = LABELISH.exec(t);
    if (label) {
      lines.push(`[${label[1].replace(/\s+/g, ' ').replace(/\b([a-z])/g, (c) => c.toUpperCase())}]`);
      continue;
    }
    if (p.hidden) continue; // a note that was never on the screen
    if (p.level === -1 && GENERIC.test(t)) continue;
    lines.push(...t.split('\n'));
  }
  // The song's name repeated as the first line isn't a lyric (and must go before stanza numbers are looked for).
  const first = lines.findIndex((l) => l);
  if (first !== -1 && normalizeName(lines[first]) === normalizeName(title)) lines.splice(first, 1);
  // Hymn books number their stanzas: a lone "1", "2" at the start of a stanza.
  for (let i = 0; i < lines.length; i++) if (/^\d{1,2}$/.test(lines[i]) && (i === 0 || lines[i - 1] === '') && lines[i + 1]) lines[i] = `Verse ${lines[i]}`;
  return normalizeLyrics(lines, title);
}

// "OMEMMA Lyrics by Judikay" -> { title: "OMEMMA", author: "Judikay" }; "Name (LYRICS)" -> "Name". Only the obvious web-page leftovers.
export function tidyTitle(rawTitle, rawAuthor = '') {
  let title = String(rawTitle ?? '').replace(/\s+/g, ' ').trim();
  let author = String(rawAuthor ?? '').replace(/\s+/g, ' ').trim();
  const by = /\s*[-–(]?\s*lyrics\s+by\s+(.+?)\)?$/i.exec(title);
  if (by) {
    if (!author) author = by[1].trim();
    title = title.slice(0, by.index);
  }
  title = title.replace(/\s*[-–]?\s*\(?\blyrics\b\)?\s*$/i, '').replace(/^\*+|\*+$/g, '').replace(/[\s–,;:-]+$/g, '').trim();
  return { title: titleCase(title || String(rawTitle ?? '').trim()).slice(0, 200), author: author.slice(0, 200) };
}

async function openDb(buffer, dir, name) {
  let sqlite;
  try {
    sqlite = await import('node:sqlite');
  } catch {
    throw Object.assign(new Error('This server’s Node.js is too old to read EasyWorship files (it needs Node 22.13 or newer).'), { status: 500 });
  }
  const file = path.join(dir, name);
  fs.writeFileSync(file, buffer);
  try {
    return new sqlite.DatabaseSync(file, { readOnly: true });
  } catch {
    throw Object.assign(new Error(`${name} isn’t an EasyWorship database. Choose the Songs.db and SongWords.db files from EasyWorship’s Databases\\Data folder.`), { status: 400 });
  }
}

// Reads the two EasyWorship files (as Buffers) -> [{ ewId, title, author, copyright, lyrics }] in EasyWorship's own order.
// Nothing is written to either file.
export async function readEasyWorship({ songs, words }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `ew-${crypto.randomBytes(4).toString('hex')}-`));
  let a = null;
  let b = null;
  try {
    a = await openDb(songs, dir, 'Songs.db');
    b = await openDb(words, dir, 'SongWords.db');
    let rows;
    let lyricRows;
    try {
      // (only the columns are selected: they use a collation Node doesn't have, so nothing here sorts or compares on them)
      rows = a.prepare('SELECT rowid AS id, title, author, copyright FROM song').all();
      lyricRows = b.prepare('SELECT song_id, words FROM word').all();
    } catch {
      throw Object.assign(new Error('These don’t look like EasyWorship’s song files (no song / word tables). Use Songs.db first and SongWords.db second.'), { status: 400 });
    }
    const rtf = new Map(lyricRows.map((r) => [Number(r.song_id), r.words]));
    return rows
      .map((r) => {
        const { title, author } = tidyTitle(r.title, r.author);
        const lyrics = lyricsFromRtf(rtf.get(Number(r.id)) ?? '', title);
        return { ewId: Number(r.id), title, author, copyright: String(r.copyright ?? '').trim(), lyrics };
      })
      .filter((s) => s.title);
  } finally {
    try {
      a?.close();
      b?.close();
    } catch {
      // closing a file that never opened
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const key = (t) => String(t).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const fingerprint = (l) => key(l.replace(/\[[^\]]*\]/g, ' '));

// Decides what happens to each song: 'new' (will be added), 'exists' (the library already has a song with that title), 'empty' (no lyrics)
// or 'same' (the same title and words appear earlier in this file). A second, different song with the same title is kept, as "Title (2)".
export function planImport(songs, existingTitles) {
  const have = new Set([...existingTitles].map(key));
  const firstOf = new Map(); // title key -> fingerprint of the first one seen
  return songs.map((s) => {
    const k = key(s.title);
    if (!s.lyrics) return { ...s, status: 'empty' };
    if (have.has(k)) return { ...s, status: 'exists' };
    const fp = fingerprint(s.lyrics);
    if (firstOf.has(k)) {
      if (firstOf.get(k) === fp) return { ...s, status: 'same' };
      let n = 2;
      while (have.has(key(`${s.title} (${n})`)) || firstOf.has(key(`${s.title} (${n})`))) n++;
      const title = `${s.title} (${n})`;
      firstOf.set(key(title), fp);
      return { ...s, title, status: 'new' };
    }
    firstOf.set(k, fp);
    return { ...s, status: 'new' };
  });
}

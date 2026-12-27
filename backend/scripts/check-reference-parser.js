// Checks the Bible reference parser (src/services/bible/reference.js) against a long list of ways people type a reference, and that the
// copy the app keeps on each device (frontend/src/lib/offline/bibleReference.js) is byte-for-byte the same file. Run:
//   node scripts/check-reference-parser.js
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { bookName, parseReference } from '../src/services/bible/books.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const server = path.join(here, '..', 'src', 'services', 'bible', 'reference.js');
const device = path.join(here, '..', '..', 'frontend', 'src', 'lib', 'offline', 'bibleReference.js');

// "Daniel 3:2", "Romans 8:28-30,32", "Psalms 23" (whole chapter), or null.
function show(r) {
  if (!r) return null;
  let v = '';
  if (r.verses) {
    const parts = [];
    for (let i = 0; i < r.verses.length; ) {
      let j = i;
      while (j + 1 < r.verses.length && r.verses[j + 1] === r.verses[j] + 1) j++;
      parts.push(j > i ? `${r.verses[i]}-${r.verses[j]}` : `${r.verses[i]}`);
      i = j + 1;
    }
    v = `:${parts.join(',')}`;
  }
  return `${bookName(r.book)} ${r.chapter}${v}${r.fuzzy ? ' ~' : ''}`;
}

// [what was typed, what it should become]. A trailing " ~" marks a book name that was mis-spelt and corrected.
const CASES = [
  // the ways to write chapter and verse
  ['John 3:16', 'John 3:16'],
  ['john 3 16', 'John 3:16'],
  ['daniel 3 2', 'Daniel 3:2'],
  ['Daniel 3:2', 'Daniel 3:2'],
  ['DANIEL 3 : 2', 'Daniel 3:2'],
  ['daniel 3 vs 2', 'Daniel 3:2'],
  ['daniel 3 vs. 2', 'Daniel 3:2'],
  ['daniel 3 v 2', 'Daniel 3:2'],
  ['daniel 3 ver 2', 'Daniel 3:2'],
  ['daniel 3 verse 2', 'Daniel 3:2'],
  ['daniel chapter 3 verse 2', 'Daniel 3:2'],
  ['daniel ch 3 v 2-4', 'Daniel 3:2-4'],
  ['daniel ch. 3 v. 2', 'Daniel 3:2'],
  ['dan 3 2', 'Daniel 3:2'],
  ['dan. 3.2', 'Daniel 3:2'],
  ['dan 3,2', 'Daniel 3:2'],
  ['daniel3:2', 'Daniel 3:2'],
  ['dan3 2', 'Daniel 3:2'],
  ['  dan   3   2  ', 'Daniel 3:2'],
  ['Daniel 3:2-', 'Daniel 3:2'],
  ['daniel three two', 'Daniel 3:2'],
  ['john three sixteen', 'John 3:16'],
  ['psalm twenty three', 'Psalms 23'],
  ['psalm one hundred and nineteen', 'Psalms 119'],
  ['psalm 119 one hundred and five', 'Psalms 119:105'],
  ['Jn 3:16', 'John 3:16'],
  ['jn3:16', 'John 3:16'],
  ['john 3,16', 'John 3:16'],
  // ranges and lists
  ['romans 8 28-30', 'Romans 8:28-30'],
  ['romans 8 28 - 30', 'Romans 8:28-30'],
  ['romans 8:28 to 30', 'Romans 8:28-30'],
  ['romans 8 28 through 30', 'Romans 8:28-30'],
  ['go to romans 8 28 to 30', 'Romans 8:28-30'],
  ['john 3 16 18', 'John 3:16-18'],
  ['john 3 16, 18', 'John 3:16,18'],
  ['john 3:16,18-20', 'John 3:16,18-20'],
  ['Romans 8:28-30,32', 'Romans 8:28-30,32'],
  ['gen 1 1 3', 'Genesis 1:1-3'],
  ['prov 3 5 6', 'Proverbs 3:5-6'],
  ['ps 23 1 6', 'Psalms 23:1-6'],
  ['psalm 23 verses 1 to 6', 'Psalms 23:1-6'],
  // whole chapters, and a book alone
  ['psalm 23', 'Psalms 23'],
  ['John 3', 'John 3'],
  ['john chapter 3', 'John 3'],
  ['John', 'John 1'],
  ['ruth', 'Ruth 1'],
  ['book of ruth 2', 'Ruth 2'],
  ['the book of ruth', 'Ruth 1'],
  // numbered books
  ['1 cor 13 4-7', '1 Corinthians 13:4-7'],
  ['1cor13:4', '1 Corinthians 13:4'],
  ['1 corinthians 13', '1 Corinthians 13'],
  ['I Corinthians 13:4', '1 Corinthians 13:4'],
  ['ii kings 5 14', '2 Kings 5:14'],
  ['2 kings 5 14', '2 Kings 5:14'],
  ['first john 3 16', '1 John 3:16'],
  ['1st john 3 16', '1 John 3:16'],
  ['second timothy 3 16', '2 Timothy 3:16'],
  ['2nd timothy 3:16-17', '2 Timothy 3:16-17'],
  ['2 tim 3 16-17', '2 Timothy 3:16-17'],
  ['1 sam 17 45', '1 Samuel 17:45'],
  ['first samuel 17:45', '1 Samuel 17:45'],
  ['i sam 17 45', '1 Samuel 17:45'],
  ['3 john 4', '3 John 1:4'],
  ['iii john 4', '3 John 1:4'],
  // books with one chapter: a lone number is the verse
  ['jude 5', 'Jude 1:5'],
  ['jude 1', 'Jude 1'],
  ['jude 1 5', 'Jude 1:5'],
  ['jude 5 8', 'Jude 1:5-8'],
  ['obadiah 15', 'Obadiah 1:15'],
  ['philemon 6', 'Philemon 1:6'],
  ['jude verse 5', 'Jude 1:5'],
  // names with spaces and other spellings
  ['song of solomon 2 1', 'Song of Solomon 2:1'],
  ['song of songs 2:1', 'Song of Solomon 2:1'],
  ['song 2 1', 'Song of Solomon 2:1'],
  ['acts of the apostles 2 38', 'Acts 2:38'],
  ['acts 2 38', 'Acts 2:38'],
  ['revelation chapter 21 verse 4', 'Revelation 21:4'],
  ['revelations 3 20', 'Revelation 3:20'],
  ['the revelation 21 4', 'Revelation 21:4'],
  ['is 40 31', 'Isaiah 40:31'],
  ['jer 29 11', 'Jeremiah 29:11'],
  ['jon 1 17', 'Jonah 1:17'],
  ['mt 5 3', 'Matthew 5:3'],
  ['matt 5:3-12', 'Matthew 5:3-12'],
  ['phil 4 13', 'Philippians 4:13'],
  ['heb 11 1', 'Hebrews 11:1'],
  // names completed (no mark) or mis-spelt (marked ~)
  ['phili 4 13', 'Philippians 4:13'],
  ['hebrew 11 1', 'Hebrews 11:1'],
  ['deuter 6 4', 'Deuteronomy 6:4'],
  ['danile 3 2', 'Daniel 3:2 ~'],
  ['romnas 8 28', 'Romans 8:28 ~'],
  ['galations 3 28', 'Galatians 3:28 ~'],
  ['phillipians 4 13', 'Philippians 4:13 ~'],
  ['deutronomy 6 4', 'Deuteronomy 6:4 ~'],
  ['ephesions 2 8', 'Ephesians 2:8 ~'],
  ['corinthians 13 4', null], // 1 or 2? don't guess
  // NOT references: these must stay word searches
  ['love', null],
  ['is love', null],
  ['faith hope and love', null],
  ['the lord is my shepherd', null],
  ['for god so loved the world', null],
  ['woman with the issue of blood', null],
  ['in the beginning', null],
  ['jesus wept', null],
  ['what is grace', null],
  ['john says hello', null],
  ['john 3 16 says', null],
  ['mary 3 2', null],
  ['joy 3 2', null],
  ['3 16', null],
  ['16', null],
  ['', null],
  ['   ', null],
  ['a', null],
  // out of range or nonsense numbers
  ['john 0', null],
  ['psalm 151', null],
  ['john 3 0', null],
  ['john 3:16-15', null],
  ['john 3:16-4:2', null],
];

let pass = 0;
let fail = 0;
for (const [input, want] of CASES) {
  const got = show(parseReference(input));
  if (got === want) pass++;
  else {
    fail++;
    console.log(`FAIL  ${JSON.stringify(input).padEnd(36)} expected ${want}  got ${got}`);
  }
}

// The same file on the server and on the device.
if (fs.existsSync(device)) {
  const same = fs.readFileSync(server, 'utf8') === fs.readFileSync(device, 'utf8');
  console.log(same ? 'PASS  the offline copy of the parser is identical' : 'FAIL  frontend/src/lib/offline/bibleReference.js differs from the server copy: copy backend/src/services/bible/reference.js over it');
  if (same) pass++;
  else fail++;
} else {
  console.log('NOTE  frontend/src/lib/offline/bibleReference.js does not exist yet');
}

// The built-in stories index is mirrored on the device too (it is plain data, so it must match the server's).
const topicsServer = path.join(here, '..', 'src', 'services', 'bible', 'topics.js');
const topicsDevice = path.join(here, '..', '..', 'frontend', 'src', 'lib', 'offline', 'bibleTopics.js');
if (fs.existsSync(topicsDevice)) {
  const same = fs.readFileSync(topicsServer, 'utf8') === fs.readFileSync(topicsDevice, 'utf8');
  console.log(same ? 'PASS  the offline copy of the stories and topics index is identical' : 'FAIL  frontend/src/lib/offline/bibleTopics.js differs from backend/src/services/bible/topics.js: copy the server file over it');
  if (same) pass++;
  else fail++;
}

// A speed check: this runs as someone types.
const t = performance.now();
for (let i = 0; i < 20000; i++) parseReference(CASES[i % CASES.length][0]);
console.log(`speed: ${Math.round(((performance.now() - t) / 20000) * 1000)} µs per parse`);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

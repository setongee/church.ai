import sharp from 'sharp';

// Personalised pictures the church bot sends: "I'll be attending ..." for someone who said they're coming, and a birthday card.
// Drawn as SVG and rendered with sharp, so there's no browser involved and it takes a fraction of a second.

const W = 1080;
const H = 1350;
const SERIF = "Georgia, 'Liberation Serif', 'DejaVu Serif', serif";
const SANS = "'Helvetica Neue', Helvetica, Arial, 'Liberation Sans', 'DejaVu Sans', sans-serif";

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Breaks `text` into lines of at most `max` characters (words are never split unless one is longer than the line).
export function wrap(text, max, maxLines = 4) {
  const lines = [];
  let line = '';
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    if (!line) line = word;
    else if ((line + ' ' + word).length <= max) line += ' ' + word;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = kept[maxLines - 1].replace(/[\s.,;:!-]*$/, '') + '…';
    return kept;
  }
  return lines;
}

// A block of centred lines starting at `y`; returns the svg and where the next block can start.
function block(lines, { y, size, fill, family = SANS, weight = 400, gap = 1.25, spacing = 0, opacity = 1 }) {
  const step = size * gap;
  const svg = lines
    .map((l, i) => `<text x="${W / 2}" y="${y + i * step}" text-anchor="middle" font-family="${family}" font-size="${size}" font-weight="${weight}" fill="${fill}" letter-spacing="${spacing}" opacity="${opacity}">${esc(l)}</text>`)
    .join('');
  return { svg, next: y + lines.length * step };
}

// A font size (Georgia bold is about 0.62em per character) that keeps the longest of `lines` inside the frame.
const fitSize = (lines, max, min) => Math.max(min, Math.min(max, Math.floor(860 / (Math.max(...lines.map((l) => l.length), 1) * 0.62))));

function frame({ top, bottom, accent, body }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.28" r="0.6"><stop offset="0" stop-color="${accent}" stop-opacity="0.35"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>
  <rect x="48" y="48" width="${W - 96}" height="${H - 96}" rx="6" fill="none" stroke="${accent}" stroke-opacity="0.55" stroke-width="3"/>
  ${body}
</svg>`;
}

const rule = (y, accent) => `<rect x="${W / 2 - 60}" y="${y}" width="120" height="4" fill="${accent}"/>`;

// "I'll be attending <event>" for one person. `when` and `where` are optional lines of detail.
export function attendingSvg({ name, title, when = '', where = '', church = '' }) {
  const accent = '#e7c46b';
  const parts = [];
  let y = 250;
  const kick = block(['I WILL BE ATTENDING'], { y, size: 42, fill: accent, weight: 700, spacing: 10 });
  parts.push(kick.svg);
  const titleLines = wrap(title, 15, 3);
  // Georgia bold is about 0.62em per character: size the title so its longest line stays well inside the frame.
  // Capped by width and by a fixed height budget, so the date, venue and name below always have room.
  const titleSize = Math.min(fitSize(titleLines, 138, 56), Math.floor(330 / (titleLines.length * 1.12)));
  const t = block(titleLines, { y: kick.next + 110, size: titleSize, fill: '#ffffff', family: SERIF, weight: 700, gap: 1.12 });
  parts.push(t.svg);
  y = t.next + 10;
  parts.push(rule(y, accent));
  y += 90;
  if (when) {
    const b = block(wrap(when, 36, 1), { y, size: 48, fill: '#ffffff', weight: 600 });
    parts.push(b.svg);
    y = b.next;
  }
  if (where) {
    const b = block(wrap(where, 42, 1), { y: y + 6, size: 40, fill: '#ffffff', opacity: 0.85 });
    parts.push(b.svg);
    y = b.next;
  }
  // The person's name sits low on the card.
  const nm = String(name || '').trim();
  if (nm) {
    parts.push(rule(H - 380, accent));
    const nameLines = wrap(nm, 26, 2);
    parts.push(block(nameLines, { y: H - 240 - (nameLines.length - 1) * 40, size: Math.min(fitSize(nameLines, 92, 44), nameLines.length > 1 ? 72 : 92), fill: '#ffffff', family: SERIF, weight: 700, gap: 1.05 }).svg);
  }
  if (church) parts.push(block([church.toUpperCase()], { y: H - 120, size: 32, fill: accent, weight: 600, spacing: 6 }).svg);
  return frame({ top: '#1b2a4e', bottom: '#0b1226', accent, body: parts.join('') });
}

export function birthdaySvg({ name, church = '' }) {
  const accent = '#ffd27a';
  const parts = [];
  parts.push(block(['HAPPY'], { y: 330, size: 120, fill: '#ffffff', family: SERIF, weight: 700, spacing: 14 }).svg);
  parts.push(block(['BIRTHDAY'], { y: 470, size: 120, fill: accent, family: SERIF, weight: 700, spacing: 10 }).svg);
  parts.push(rule(540, accent));
  const nm = String(name || '').trim();
  const nameLines = wrap(nm, 14, 2);
  const n = block(nameLines, { y: 700, size: fitSize(nameLines, 140, 56), fill: '#ffffff', family: SERIF, weight: 700, gap: 1.1 });
  parts.push(n.svg);
  const msg = block(wrap('May this new year of your life be full of God’s grace, joy and favour.', 34, 3), { y: Math.max(n.next + 50, 900), size: 44, fill: '#ffffff', opacity: 0.9 });
  parts.push(msg.svg);
  if (church) parts.push(block([church.toUpperCase()], { y: H - 120, size: 32, fill: accent, weight: 600, spacing: 6 }).svg);
  return frame({ top: '#4a1d5e', bottom: '#1a0b2a', accent, body: parts.join('') });
}

export const attendingPoster = async (input) => sharp(Buffer.from(attendingSvg(input))).png().toBuffer();
export const birthdayPoster = async (input) => sharp(Buffer.from(birthdaySvg(input))).png().toBuffer();

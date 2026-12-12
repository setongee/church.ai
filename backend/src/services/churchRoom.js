// What has just been said in a group, kept in memory only (never saved, gone on a restart) so the bot can follow a conversation:
// what a reply refers to, who is talking to whom, the mood. Only groups the bot is switched on in are noted.

const MAX_LINES = 24;
const KEEP_MS = 6 * 3600_000;
const rooms = new Map();

const clean = (t) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 280);

// line: { id, who, role ('pastor'|'admin'|'member'|'bot'), text }
export function noteRoom(groupId, line) {
  const text = clean(line.text);
  if (!text) return;
  const list = rooms.get(groupId) || [];
  list.push({ id: line.id || '', who: String(line.who || 'Someone').slice(0, 60), role: line.role || 'member', text, at: Date.now() });
  while (list.length > MAX_LINES) list.shift();
  rooms.set(groupId, list);
}

const fresh = (groupId) => (rooms.get(groupId) || []).filter((l) => Date.now() - l.at < KEEP_MS);

// The last few lines before `exceptId`, as text for the AI. The bot's own lines say "You".
export function roomText(groupId, { exceptId = '', limit = 14 } = {}) {
  const lines = fresh(groupId).filter((l) => !exceptId || l.id !== exceptId).slice(-limit);
  return lines.map((l) => `- ${l.role === 'bot' ? 'You (the assistant)' : `${l.who}${l.role === 'pastor' ? ' (pastor)' : l.role === 'admin' ? ' (admin)' : ''}`}: ${l.text}`).join('\n');
}

// The bot's last few lines in the group (to stop it repeating itself).
export const botLines = (groupId, n = 4) => fresh(groupId).filter((l) => l.role === 'bot').slice(-n).map((l) => l.text);

export const __resetRoom = () => rooms.clear();

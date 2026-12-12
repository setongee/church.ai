import { BotPerson } from '../models/BotPerson.model.js';

// Who is who. A pastor, the admin or a department's contact is matched to a message's sender by WhatsApp number (the real
// number, or the hidden id a group may show instead). What a message says about itself never counts.

export const digitsOf = (jid) => String(jid || '').split('@')[0].split(':')[0].replace(/\D/g, '');

// Every id we have for the sender of a message read by readMessage().
export function senderIds(m) {
  const ids = new Set();
  const key = String(m?.senderKey || '');
  for (const d of [digitsOf(m?.senderJid), key.startsWith('lid:') ? digitsOf(key.slice(4)) : digitsOf(key), digitsOf(m?.senderPhone)]) if (d) ids.add(d);
  return ids;
}

const idsOfPerson = (p) => [digitsOf(p?.phone), digitsOf(p?.jid)].filter(Boolean);
export const isPerson = (m, p) => {
  const mine = senderIds(m);
  return idsOfPerson(p).some((d) => mine.has(d));
};
export const hasContact = (p) => Boolean(p && (digitsOf(p.phone) || digitsOf(p.jid)));

// { role: 'pastor' | 'admin' | 'member', person } for the sender. A person listed as both counts as the higher: pastor.
export function roleOf(config, m) {
  const hits = (config.people || []).filter((p) => isPerson(m, p));
  const pastor = hits.find((p) => p.role === 'pastor');
  if (pastor) return { role: 'pastor', person: pastor };
  const admin = hits.find((p) => p.role === 'admin');
  return admin ? { role: 'admin', person: admin } : { role: 'member', person: null };
}
export const isAuthority = (role) => role === 'pastor' || role === 'admin';

// How to tag someone in a group: the jid goes in `mentions`, and `@<digits>` in the text.
export function tagOf(p) {
  const jid = p?.jid || (digitsOf(p?.phone) ? `${digitsOf(p.phone)}@s.whatsapp.net` : '');
  return jid ? { jid, text: `@${digitsOf(jid)}`, name: p.name || '' } : null;
}

// The people the AI may name, with short ids (p1, p2...) so it never sees or handles a phone number.
export function peopleForAi(config) {
  return (config.people || []).map((p, i) => ({ id: `p${i + 1}`, name: p.name || 'Someone', role: p.role, person: p })).filter((x) => tagOf(x.person));
}

export function departmentsForAi(config) {
  return (config.departments || []).filter((d) => d.name).map((d, i) => ({ id: `d${i + 1}`, dept: d }));
}

// ---- names seen in groups ----------------------------------------------------------------------------------------------------------

const lastLearned = new Map(); // key -> { name, at }: so a busy group doesn't write to the database on every message
export async function learnPerson(m) {
  const name = String(m?.senderName || '').trim().slice(0, 80);
  const key = String(m?.senderKey || '');
  if (!key || !name) return;
  const before = lastLearned.get(key);
  if (before && before.name === name && Date.now() - before.at < 3600_000) return;
  lastLearned.set(key, { name, at: Date.now() });
  if (lastLearned.size > 2000) lastLearned.delete(lastLearned.keys().next().value);
  await BotPerson.updateOne({ key }, { $set: { name, jid: m.senderJid || '', phone: digitsOf(m.senderPhone), seenAt: new Date() } }, { upsert: true }).catch((e) => console.error('[church-bot] couldn’t note a name', e.message));
}
export const __forgetLearned = () => lastLearned.clear();

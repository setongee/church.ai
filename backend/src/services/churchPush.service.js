import fs from 'fs';
import path from 'path';
import { BotMessage } from '../models/BotMessage.model.js';
import { UPLOADS_DIR } from '../middlewares/upload.js';
import { io } from './churchIo.js';
import { memberDigits } from './churchInvite.service.js';

// Messages the church office pushes to a WhatsApp group from the admin: text and attachments, now or at a set time, tagging
// nobody, everybody, or chosen numbers.

export const PUSH_DIR = path.join(UPLOADS_DIR, 'church-bot');
fs.mkdirSync(PUSH_DIR, { recursive: true });

const userPart = (jid) => String(jid || '').split('@')[0].split(':')[0];
const bad = (message, status = 400) => Object.assign(new Error(message), { status });

export const kindOf = (mimetype = '') => (mimetype.startsWith('image/') ? 'image' : mimetype.startsWith('video/') ? 'video' : mimetype.startsWith('audio/') ? 'audio' : 'document');

// Works out who is tagged. 'all' writes "@all" at the front and tags every member behind the scenes, so everyone is notified
// without a long list of names; 'numbers' tags the chosen people and writes their @ at the front. A number that isn't in the group stops the send, so a typo is never silent.
async function resolveTags(groupId, target, numbers) {
  if (target === 'all') return { mentions: (await io.members(groupId)).map((m) => m.jid), lead: '@all ' };
  if (target !== 'numbers') return { mentions: [], lead: '' };
  const wanted = [...new Set(numbers.map(memberDigits).filter(Boolean))];
  if (!wanted.length) throw bad('Choose at least one number to tag.');
  const members = await io.members(groupId);
  const jids = [];
  const missing = [];
  for (const phone of wanted) {
    const found = members.find((m) => m.phone === phone);
    if (found) jids.push(found.jid);
    else missing.push(phone);
  }
  if (missing.length) throw bad(`These numbers aren’t in the group: ${missing.join(', ')}.`);
  return { mentions: jids, lead: `${jids.map((j) => `@${userPart(j)}`).join(' ')} ` };
}

// Sends one message (text and/or files) to a group. `files` are { path, name, mimetype, kind } already on disk.
export async function pushNow({ groupId, text = '', files = [], target = 'none', numbers = [] }) {
  if (!/@g\.us$/.test(groupId || '')) throw bad('Pick a WhatsApp group first.');
  const body = String(text).trim();
  if (!body && !files.length) throw bad('Write a message or attach a file.');
  if (!io.connected()) throw bad('WhatsApp isn’t connected. Link the number first.', 409);
  const { mentions, lead } = await resolveTags(groupId, target, numbers);
  const caption = `${lead}${body}`.trim();
  const sends = [];
  if (!files.length) sends.push({ text: caption, mentions });
  files.forEach((f, i) => {
    const first = i === 0;
    const media = { url: f.path };
    const withText = first ? { caption, mentions } : {};
    if (f.kind === 'image') sends.push({ image: media, ...withText });
    else if (f.kind === 'video') sends.push({ video: media, mimetype: f.mimetype || 'video/mp4', ...withText });
    else if (f.kind === 'audio') {
      if (first && caption) sends.push({ text: caption, mentions });
      sends.push({ audio: media, mimetype: f.mimetype || 'audio/mpeg' });
    } else sends.push({ document: media, fileName: f.name || path.basename(f.path), mimetype: f.mimetype || 'application/octet-stream', ...withText });
  });
  for (const content of sends) await io.send(groupId, content);
  return { sent: sends.length };
}

const removeFiles = (files) => files.forEach((f) => fs.promises.rm(f.path, { force: true }).catch(() => {}));

// Sends the scheduled messages whose time has come. A weekly one is moved a week on. A message more than six hours late is
// dropped rather than surprising people after the fact.
export async function runBotMessages(now = new Date()) {
  if (!io.connected()) return;
  for (;;) {
    const doc = await BotMessage.findOneAndUpdate({ status: 'scheduled', sendAt: { $lte: now } }, { status: 'sending' }, { sort: { sendAt: 1 }, new: true });
    if (!doc) break;
    try {
      if (now.getTime() - doc.sendAt.getTime() > 6 * 3600 * 1000) throw new Error('Missed its time (the server was off or WhatsApp was disconnected).');
      await pushNow({ groupId: doc.groupId, text: doc.text, files: doc.files, target: doc.target, numbers: doc.numbers });
      if (doc.repeat === 'weekly') {
        let next = new Date(doc.sendAt.getTime() + 7 * 86400000);
        while (next <= now) next = new Date(next.getTime() + 7 * 86400000);
        await BotMessage.updateOne({ _id: doc._id }, { status: 'scheduled', sendAt: next, sentAt: new Date(), error: '' });
      } else {
        await BotMessage.updateOne({ _id: doc._id }, { status: 'sent', sentAt: new Date(), error: '' });
        removeFiles(doc.files);
      }
    } catch (err) {
      console.error('[church-bot] scheduled message failed', String(doc._id), err.message);
      // A weekly message that failed once still goes out next week; the error stays visible on it.
      if (doc.repeat === 'weekly') {
        let next = new Date(doc.sendAt.getTime() + 7 * 86400000);
        while (next <= now) next = new Date(next.getTime() + 7 * 86400000);
        await BotMessage.updateOne({ _id: doc._id }, { status: 'scheduled', sendAt: next, error: String(err.message).slice(0, 300) });
      } else await BotMessage.updateOne({ _id: doc._id }, { status: 'failed', error: String(err.message).slice(0, 300) });
    }
  }
}

export async function cancelMessage(id) {
  const doc = await BotMessage.findOneAndUpdate({ _id: id, status: { $in: ['scheduled', 'failed'] } }, { status: 'cancelled' }, { new: true });
  if (doc) removeFiles(doc.files);
  return doc;
}

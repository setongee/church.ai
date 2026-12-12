import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pino from 'pino';
import QRCode from 'qrcode';
import makeWASocket, { Browsers, DisconnectReason, downloadContentFromMessage, fetchLatestBaileysVersion, fetchLatestWaWebVersion, useMultiFileAuthState } from '@whiskeysockets/baileys';

// Posts to WhatsApp groups from a dedicated number linked as a "linked device" (scan a QR once, like WhatsApp Web).
// This is the unofficial route: use a number that is only for this app, and keep the volume low.
const AUTH_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '.whatsapp-auth');
const logger = pino({ level: 'silent' });

let sock = null;
let starting = null;
let wantConnected = false;
const state = { status: 'disconnected', qr: '', number: '', error: '' };

// Things that want to hear incoming group messages (the church bot). Each handler gets ({ msg, me }) and must never throw out of here.
const messageHandlers = new Set();
export const onGroupMessage = (fn) => {
  messageHandlers.add(fn);
  return () => messageHandlers.delete(fn);
};
// Who the linked number is: its phone id and its newer "LID" id (groups may mention either one).
const myIds = () => [sock?.user?.id, sock?.user?.lid].filter(Boolean);

export const hasSavedSession = () => fs.existsSync(path.join(AUTH_DIR, 'creds.json'));
export const whatsappStatus = () => ({ ...state });

// WhatsApp refuses clients that announce an old web version (error 405 "Connection Failure": it started on 30 Nov 2026, and the
// version built into the library is behind). So the live version is asked for from WhatsApp itself, and only if that fails does
// the library's own list get used.
async function currentWaVersion() {
  const within = (p, ms) => Promise.race([p, new Promise((_, reject) => setTimeout(() => reject(new Error('timed out')), ms))]);
  try {
    const { version } = await within(fetchLatestWaWebVersion(), 6000);
    if (Array.isArray(version) && version.length === 3) return version;
  } catch (err) {
    console.warn('[whatsapp] couldn’t read the live WhatsApp Web version:', err.message);
  }
  return (await within(fetchLatestBaileysVersion(), 6000).catch(() => ({ version: undefined }))).version;
}

let refusals = 0; // connections in a row that WhatsApp refused

async function open() {
  const { state: auth, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  const version = await currentWaVersion();
  state.status = 'connecting';
  state.error = '';
  const s = makeWASocket({ auth, version, logger, browser: Browsers.macOS('Desktop'), markOnlineOnConnect: false, syncFullHistory: false });
  sock = s;
  s.ev.on('creds.update', saveCreds);
  s.ev.on('messages.upsert', ({ messages, type }) => {
    if (s !== sock || type !== 'notify' || !messageHandlers.size) return; // 'notify' = new messages (not history)
    for (const msg of messages) {
      if (msg.key?.fromMe || !/@g\.us$/.test(msg.key?.remoteJid || '') || !msg.message) continue;
      for (const fn of messageHandlers) Promise.resolve(fn({ msg, me: myIds() })).catch((e) => console.error('[whatsapp] message handler failed', e.message));
    }
  });
  s.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (s !== sock) return;
    if (qr) {
      state.status = 'qr';
      state.qr = await QRCode.toDataURL(qr, { margin: 1, width: 280 });
    }
    if (connection === 'open') {
      refusals = 0;
      state.status = 'connected';
      state.qr = '';
      state.number = (s.user?.id ?? '').split(':')[0].split('@')[0];
    }
    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode;
      console.log(`[whatsapp] connection closed (code ${code ?? '?'}): ${lastDisconnect?.error?.message ?? 'no reason given'}`);
      sock = null;
      state.qr = '';
      if (code === DisconnectReason.loggedOut) {
        // Unlinked from the phone: the saved session is useless now.
        fs.rmSync(AUTH_DIR, { recursive: true, force: true });
        Object.assign(state, { status: 'disconnected', number: '', error: 'This number was unlinked from WhatsApp. Connect it again.' });
        wantConnected = false;
      } else if (code === 405 && ++refusals >= 4) {
        // Refused over and over: say so instead of showing "Connecting…" for ever.
        wantConnected = false;
        refusals = 0;
        Object.assign(state, { status: 'disconnected', error: 'WhatsApp refused the connection (error 405). This is on WhatsApp’s side or the connection library is out of date. Try again in a few minutes.' });
      } else if (wantConnected) {
        state.status = 'connecting';
        setTimeout(() => start().catch((e) => console.error('[whatsapp] reconnect failed', e.message)), code === DisconnectReason.restartRequired ? 0 : 3000);
      } else state.status = 'disconnected';
    }
  });
}

// Starts (or resumes) the connection. With no saved session this produces a QR code to scan.
export function start() {
  wantConnected = true;
  if (sock || starting) return starting ?? Promise.resolve();
  starting = open().finally(() => (starting = null));
  return starting;
}

export async function logoutWhatsapp() {
  wantConnected = false;
  const s = sock;
  sock = null;
  try {
    await s?.logout();
  } catch {
    s?.end(undefined);
  }
  fs.rmSync(AUTH_DIR, { recursive: true, force: true });
  Object.assign(state, { status: 'disconnected', qr: '', number: '', error: '' });
}

function ready() {
  if (!sock || state.status !== 'connected') throw Object.assign(new Error('WhatsApp isn’t connected. Link the number first.'), { status: 409 });
  return sock;
}

// The name people see for this number (and find in the @ list).
export async function setProfileName(name) {
  await ready().updateProfileName(String(name).trim().slice(0, 25));
}

export async function listGroups() {
  const groups = await ready().groupFetchAllParticipating();
  return Object.values(groups)
    .map((g) => ({ id: g.id, name: g.subject, size: g.participants?.length ?? 0 }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// `file` is a local path to a picture or video; `text` is the message (or the caption when there's a file).
export async function sendToGroup({ groupId, text = '', file, kind }) {
  const s = ready();
  if (!/@g\.us$/.test(groupId || '')) throw Object.assign(new Error('Pick a WhatsApp group first.'), { status: 400 });
  const caption = String(text).trim();
  if (!file) {
    if (!caption) throw Object.assign(new Error('Nothing to send.'), { status: 400 });
    return s.sendMessage(groupId, { text: caption });
  }
  const media = { url: file };
  return s.sendMessage(groupId, kind === 'video' ? { video: media, caption, mimetype: 'video/mp4' } : { image: media, caption });
}

// Sends anything Baileys can send (text with mentions, an image buffer...) to a group; `quoted` is the message being replied to.
export async function sendRaw(groupId, content, quoted) {
  const s = ready();
  if (!/@g\.us$/.test(groupId || '')) throw Object.assign(new Error('Pick a WhatsApp group first.'), { status: 400 });
  return s.sendMessage(groupId, content, quoted ? { quoted } : undefined);
}

const digitsOf = (jid) => String(jid || '').split('@')[0].split(':')[0].replace(/\D/g, '');

// Everyone in a group (except this number), for choosing who to tag. WhatsApp may identify a member by a LID instead of a phone
// number: `phone` is the real number when WhatsApp tells us, otherwise ''. `jid` is how to tag them in that group.
export async function groupMembers(groupId) {
  const s = ready();
  if (!/@g\.us$/.test(groupId || '')) throw Object.assign(new Error('Pick a WhatsApp group first.'), { status: 400 });
  const meta = await s.groupMetadata(groupId);
  const mine = myIds().map(digitsOf);
  return (meta.participants || [])
    .map((p) => {
      const pn = [p.phoneNumber, p.id].find((j) => /@s\.whatsapp\.net$/.test(j || '')) || '';
      return { jid: p.id, phone: digitsOf(pn), admin: Boolean(p.admin) };
    })
    .filter((m) => m.jid && !mine.includes(digitsOf(m.jid)) && !mine.includes(m.phone));
}

// Downloads the picture or voice note inside a received message (`node` is its imageMessage / audioMessage). Returns a Buffer, or
// null when it is too big or can't be fetched (an expired or deleted file).
export async function downloadMediaNode(node, type, maxBytes = 8 * 1024 * 1024) {
  try {
    const stream = await downloadContentFromMessage(node, type);
    const chunks = [];
    let size = 0;
    for await (const chunk of stream) {
      size += chunk.length;
      if (size > maxBytes) return null;
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  } catch (err) {
    console.error('[whatsapp] couldn’t download media', err.message);
    return null;
  }
}

export const myNumber = () => state.number;

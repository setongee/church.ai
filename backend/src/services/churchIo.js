import { transcribeFile } from './deepgram.service.js';
import { sendSms, smsConfigured } from './sms.service.js';
import { downloadMediaNode, groupMembers, sendRaw, sendToGroup, setProfileName, whatsappStatus } from './whatsapp.service.js';

// Everything the church bot does to the outside world, in one place so tests can swap it and never touch WhatsApp, Deepgram
// or the SMS provider for real.
const real = {
  send: sendRaw, // (groupId, content, quoted)
  sendFile: sendToGroup, // ({ groupId, text, file, kind }): a calendar post's picture or video with its caption
  connected: () => whatsappStatus().status === 'connected',
  download: downloadMediaNode, // (node, 'audio' | 'image') -> Buffer | null
  transcribe: async (buffer, mimetype = 'audio/ogg') => {
    const { utterances } = await transcribeFile(buffer, String(mimetype).split(';')[0] || 'audio/ogg');
    return utterances.map((u) => u.text).join(' ').trim();
  },
  sms: sendSms, // ({ to: number or [numbers], message }) -> { ok, error?, code? }: a list is one request, same text for all
  smsReady: smsConfigured,
  setProfileName, // (name): the WhatsApp profile name of the linked number
  members: groupMembers, // (groupId) -> [{ jid, phone, admin }]
};

export const io = { ...real };
export const __setIoForTests = (o) => Object.assign(io, o ? o : real);

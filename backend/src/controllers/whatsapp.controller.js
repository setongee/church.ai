import path from 'path';
import mongoose from 'mongoose';
import { PostUpload } from '../models/PostUpload.model.js';
import { POST_DIR } from '../services/postUpload.service.js';
import { listGroups, logoutWhatsapp, sendToGroup, start, whatsappStatus } from '../services/whatsapp.service.js';

const bad = (message, status = 400) => Object.assign(new Error(message), { status });

export const status = (req, res) => res.json(whatsappStatus());

export async function connect(req, res) {
  await start();
  res.json(whatsappStatus());
}

export async function logout(req, res) {
  await logoutWhatsapp();
  res.json(whatsappStatus());
}

export async function groups(req, res) {
  res.json(await listGroups());
}

// Send a text message, or a prepared post (picture/video + caption) to one group.
export async function send(req, res) {
  const { groupId, text, uploadId } = req.body ?? {};
  let file;
  let kind;
  let caption = String(text ?? '');
  if (uploadId) {
    if (!mongoose.isValidObjectId(uploadId)) throw bad('That upload wasn’t found.', 404);
    const doc = await PostUpload.findById(uploadId);
    if (!doc) throw bad('That upload wasn’t found.', 404);
    if (doc.status !== 'ready' || !doc.mediaUrl) throw bad('This isn’t ready to send yet.');
    file = path.join(POST_DIR, path.basename(doc.mediaUrl));
    kind = doc.kind;
    if (!caption && doc.caption) caption = doc.caption;
  }
  await sendToGroup({ groupId, text: caption, file, kind });
  res.json({ ok: true });
}

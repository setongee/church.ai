import path from 'path';
import { POST_DIR } from './postUpload.service.js';
import { sendToGroup, whatsappStatus } from './whatsapp.service.js';

// Sends a post that has gone out on Instagram to the WhatsApp group chosen for it. It never throws: a WhatsApp problem must not
// undo or fail the Instagram post, so the outcome is recorded on the upload ({ sent } or { error }) for the caller to report.
export async function sendUploadToWhatsapp(doc, caption) {
  const group = doc.whatsappGroup;
  if (!group?.id) return { skipped: true };
  if (doc.whatsappSentAt) return { skipped: true, sent: true }; // already sent (a retry must not post twice)
  try {
    if (whatsappStatus().status !== 'connected') throw new Error('WhatsApp isn’t connected. Link the number again on Upload & post.');
    // The file that actually went to Instagram: the version with music when there is one.
    const file = path.join(POST_DIR, path.basename(doc.musicUrl || doc.mediaUrl));
    await sendToGroup({ groupId: group.id, text: String(caption ?? doc.caption ?? ''), file, kind: doc.musicUrl ? 'video' : doc.kind });
    doc.whatsappSentAt = new Date();
    doc.whatsappError = '';
    await doc.save();
    return { sent: true };
  } catch (err) {
    doc.whatsappError = String(err?.message || 'Couldn’t send it to WhatsApp.').slice(0, 300);
    await doc.save().catch(() => {});
    return { error: doc.whatsappError };
  }
}

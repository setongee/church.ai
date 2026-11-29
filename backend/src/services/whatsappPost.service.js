import path from 'path';
import { POST_DIR } from './postUpload.service.js';
import { io } from './churchIo.js';

// The WhatsApp groups a post goes to (chosen when posting or scheduling): the list, or the single group older posts have.
export const groupsOf = (doc) => (doc.whatsappGroups?.length ? doc.whatsappGroups.map((g) => ({ id: g.id, name: g.name })) : doc.whatsappGroup?.id ? [{ id: doc.whatsappGroup.id, name: doc.whatsappGroup.name }] : []);
const reached = (doc, id) => doc.whatsappSentTo?.includes(id) || (!doc.whatsappGroups?.length && doc.whatsappGroup?.id === id && Boolean(doc.whatsappSentAt));

// Sends a post that has gone out on Instagram to the WhatsApp groups chosen for it. It never throws: a WhatsApp problem must not
// undo or fail the Instagram post, so the outcome is recorded on the upload for the caller to report. A group it has already
// reached is skipped, so a retry never posts twice. Returns { skipped } | { sent: [names], error? }.
export async function sendUploadToWhatsapp(doc, caption) {
  const groups = groupsOf(doc);
  if (!groups.length) return { skipped: true };
  const todo = groups.filter((g) => !reached(doc, g.id));
  if (!todo.length) return { skipped: true, sent: groups.map((g) => g.name) };
  const sent = [];
  const errors = [];
  try {
    if (!io.connected()) throw new Error('WhatsApp isn’t connected. Link the number again on the Church bot page.');
    // The file that actually went to Instagram: the version with music when there is one.
    const file = path.join(POST_DIR, path.basename(doc.musicUrl || doc.mediaUrl));
    for (const g of todo) {
      try {
        await io.sendFile({ groupId: g.id, text: String(caption ?? doc.caption ?? ''), file, kind: doc.musicUrl ? 'video' : doc.kind });
        doc.whatsappSentTo.push(g.id);
        sent.push(g.name || 'group');
      } catch (err) {
        errors.push(`${g.name || 'A group'}: ${String(err?.message || 'couldn’t send')}`);
      }
    }
  } catch (err) {
    errors.push(String(err?.message || 'Couldn’t send it to WhatsApp.'));
  }
  if (sent.length) doc.whatsappSentAt = new Date();
  doc.whatsappError = errors.join(' · ').slice(0, 300);
  await doc.save().catch(() => {});
  return { sent, ...(errors.length ? { error: doc.whatsappError } : {}) };
}

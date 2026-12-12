import mongoose from 'mongoose';

// Something a pastor or the admin told the bot to remember ("every 2nd Sunday is communion Sunday", "the carol service is on
// 20 December"). The bot treats these as true and above everything else it knows, a pastor's above the admin's. They can be switched
// off or deleted on the Church bot page.
const noteSchema = new mongoose.Schema(
  {
    text: { type: String, required: true, maxlength: 400 },
    role: { type: String, enum: ['pastor', 'admin'], required: true },
    byName: { type: String, default: '' },
    byKey: { type: String, default: '' }, // who, as WhatsApp knows them
    groupId: { type: String, default: '' }, // the group it was said in ('' = added on the page)
    active: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

export const BotNote = mongoose.model('BotNote', noteSchema);

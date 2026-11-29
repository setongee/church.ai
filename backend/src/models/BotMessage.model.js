import mongoose from 'mongoose';

// A message the church office pushes to a WhatsApp group from the admin, now or at a chosen time (once, or every week).
const fileSchema = new mongoose.Schema({ path: String, name: String, mimetype: String, kind: { type: String, enum: ['image', 'video', 'audio', 'document'] } }, { _id: false });

const botMessageSchema = new mongoose.Schema(
  {
    groupId: { type: String, required: true },
    groupName: { type: String, default: '' },
    text: { type: String, default: '', maxlength: 4000 },
    files: { type: [fileSchema], default: [] },
    // Who gets tagged: nobody, everyone in the group (a hidden tag: all are notified), or the numbers listed.
    target: { type: String, enum: ['none', 'all', 'numbers'], default: 'none' },
    numbers: { type: [String], default: [] }, // phone digits (target 'numbers')
    sendAt: { type: Date, required: true, index: true },
    repeat: { type: String, enum: ['none', 'weekly'], default: 'none' },
    status: { type: String, enum: ['scheduled', 'sending', 'sent', 'failed', 'cancelled'], default: 'scheduled', index: true },
    sentAt: { type: Date, default: null },
    error: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

export const BotMessage = mongoose.model('BotMessage', botMessageSchema);

import mongoose from 'mongoose';

// A name and WhatsApp id seen in a group the bot works in, so the page can show "Ada Obi" instead of a bare number when choosing
// a pastor or a contact person. Only the name and id are kept (never what anyone said).
const personSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true }, // phone digits, or 'lid:<digits>'
    name: { type: String, default: '' },
    jid: { type: String, default: '' },
    phone: { type: String, default: '' },
    seenAt: { type: Date, default: Date.now },
  },
  { timestamps: false }
);

export const BotPerson = mongoose.model('BotPerson', personSchema);

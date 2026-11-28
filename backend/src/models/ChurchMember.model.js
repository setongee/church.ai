import mongoose from 'mongoose';

// A church member the bot knows about, for birthday wishes. Members can tell the bot their own birthday in the group, or an
// admin can add them. `key` is who they are on WhatsApp (their phone number) so a person isn't added twice.
const memberSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    key: { type: String, default: '', index: true }, // phone digits, '' when added by hand without a number
    month: { type: Number, required: true, min: 1, max: 12 },
    day: { type: Number, required: true, min: 1, max: 31 },
  },
  { timestamps: true }
);

export const ChurchMember = mongoose.model('ChurchMember', memberSchema);

// One row per message the bot has already sent by itself (a reminder, a birthday wish), so it goes out exactly once, even if
// two servers run: the unique key is claimed first.
const sentSchema = new mongoose.Schema({ key: { type: String, required: true, unique: true }, at: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 90 } });
export const BotSent = mongoose.model('BotSent', sentSchema);

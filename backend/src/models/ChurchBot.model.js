import mongoose from 'mongoose';

// The church admin bot's settings (one document). The bot lives on the linked WhatsApp number and only answers when it is
// tagged (or replied to) inside one of the groups listed here.
const botSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'main', unique: true },
    enabled: { type: Boolean, default: false },
    churchName: { type: String, default: '', trim: true },
    // Groups the bot answers in: [{ id: '1203...@g.us', name }].
    groups: { type: [new mongoose.Schema({ id: { type: String, required: true }, name: { type: String, default: '' } }, { _id: false })], default: [] },
    // What the bot may say beyond the services/events/announcements in the app: service times, address, contacts, dress code...
    about: { type: String, default: '', maxlength: 6000 },
    // Reminders the bot posts by itself. `groupId` is where they go (one of `groups`, or any group).
    reminders: {
      type: new mongoose.Schema(
        {
          enabled: { type: Boolean, default: false },
          groupId: { type: String, default: '' },
          hour: { type: Number, default: 18, min: 0, max: 23 }, // the hour (church time) the day-before reminder goes out
          sameDayHour: { type: Number, default: 7, min: 0, max: 19 }, // ...and the one on the day itself
          dayBefore: { type: Boolean, default: true },
          sameDay: { type: Boolean, default: true },
        },
        { _id: false }
      ),
      default: () => ({}),
    },
    birthdays: {
      type: new mongoose.Schema(
        {
          enabled: { type: Boolean, default: false },
          groupId: { type: String, default: '' },
          hour: { type: Number, default: 8, min: 0, max: 23 },
          poster: { type: Boolean, default: true }, // send a birthday picture with the wish
        },
        { _id: false }
      ),
      default: () => ({}),
    },
  },
  { timestamps: true }
);

export const ChurchBot = mongoose.model('ChurchBot', botSchema);

export async function getBotConfig() {
  return ChurchBot.findOneAndUpdate({ key: 'main' }, { $setOnInsert: { key: 'main' } }, { upsert: true, new: true, setDefaultsOnInsert: true });
}

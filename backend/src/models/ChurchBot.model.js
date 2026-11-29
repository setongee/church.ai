import mongoose from 'mongoose';

// The church admin bot's settings (one document). The bot lives on the linked WhatsApp number and only answers when it is
// tagged (or replied to) inside one of the groups listed here. Each group has its own settings, so the First Timers group
// can be talked to differently from the general one.
const groupReminders = new mongoose.Schema(
  {
    enabled: { type: Boolean, default: false },
    hour: { type: Number, default: 18, min: 0, max: 23 }, // the hour (church time) the day-before reminder goes out
    sameDayHour: { type: Number, default: 7, min: 0, max: 19 }, // ...and the one on the day itself
    dayBefore: { type: Boolean, default: true },
    sameDay: { type: Boolean, default: true },
    image: { type: Boolean, default: true }, // send the content calendar's picture for that day with a service reminder
    note: { type: String, default: '', maxlength: 300 }, // a line added to this group's reminders
  },
  { _id: false }
);

const groupBirthdays = new mongoose.Schema(
  {
    enabled: { type: Boolean, default: false },
    hour: { type: Number, default: 8, min: 0, max: 23 },
    poster: { type: Boolean, default: true }, // send a birthday picture with the wish
  },
  { _id: false }
);

const groupSchema = new mongoose.Schema(
  {
    id: { type: String, required: true }, // '1203...@g.us'
    name: { type: String, default: '' },
    enabled: { type: Boolean, default: true }, // answers when tagged in this group
    style: { type: String, default: '', maxlength: 800 }, // how to talk here ("First timers: very welcoming, explain things simply")
    about: { type: String, default: '', maxlength: 3000 }, // facts only for this group
    reminders: { type: groupReminders, default: () => ({}) },
    birthdays: { type: groupBirthdays, default: () => ({}) },
  },
  { _id: false }
);

const botSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'main', unique: true },
    enabled: { type: Boolean, default: false },
    churchName: { type: String, default: '', trim: true },
    groups: { type: [groupSchema], default: [] },
    // What the bot may say beyond the services/events/announcements in the app: service times, address, contacts, dress code...
    about: { type: String, default: '', maxlength: 6000 },
    // When invitation texts go out (church time): the invite itself no earlier than `firstHour`, then a reminder the evening
    // before and one on the morning of the day.
    sms: {
      type: new mongoose.Schema(
        {
          firstHour: { type: Number, default: 9, min: 0, max: 20 },
          dayBeforeHour: { type: Number, default: 17, min: 0, max: 20 },
          sameDayHour: { type: Number, default: 7, min: 0, max: 19 },
        },
        { _id: false }
      ),
      default: () => ({}),
    },
    // Before groups had their own settings these were global, with one target group each. Read once to move them across.
    reminders: { type: mongoose.Schema.Types.Mixed, default: undefined },
    birthdays: { type: mongoose.Schema.Types.Mixed, default: undefined },
  },
  { timestamps: true, minimize: false }
);

export const ChurchBot = mongoose.model('ChurchBot', botSchema);

// Moves the old global reminder/birthday settings (one target group each) onto that group, once.
function migrateLegacy(config) {
  let changed = false;
  for (const kind of ['reminders', 'birthdays']) {
    const old = config.get(kind);
    if (!old || typeof old !== 'object') continue;
    const groupId = old.groupId;
    if (groupId) {
      let g = config.groups.find((x) => x.id === groupId);
      if (!g) {
        config.groups.push({ id: groupId, name: '' });
        g = config.groups[config.groups.length - 1];
      }
      const { groupId: _drop, ...rest } = old;
      Object.assign(g[kind], rest);
    }
    config.set(kind, undefined);
    changed = true;
  }
  return changed;
}

export async function getBotConfig() {
  const config = await ChurchBot.findOneAndUpdate({ key: 'main' }, { $setOnInsert: { key: 'main' } }, { upsert: true, new: true, setDefaultsOnInsert: true });
  if (migrateLegacy(config)) await config.save();
  return config;
}

export const findGroup = (config, id) => config.groups.find((g) => g.id === id) || null;

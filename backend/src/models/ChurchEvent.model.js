import mongoose from 'mongoose';

// Something coming up at church: a one-off event (a retreat, a youth night, a conference) or a service, which can repeat
// every week (Sunday Service, Midweek Service). The bot tells people about it, reminds them, and takes "I'll be there".
const eventSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    kind: { type: String, enum: ['event', 'service'], default: 'event' },
    // The day it happens. For a weekly one this is the first day, and every later week falls on the same weekday.
    date: { type: Date, required: true, index: true },
    repeat: { type: String, enum: ['none', 'weekly'], default: 'none' },
    // A weekly one stops after this day (noon UTC), when set.
    endsOn: { type: Date, default: null },
    // Free text for the time ("5pm", "9am – 2pm"): the date above is only used for the day.
    time: { type: String, default: '', trim: true, maxlength: 60 },
    location: { type: String, default: '', trim: true, maxlength: 160 },
    description: { type: String, default: '', maxlength: 1500 },
    // Which groups hear about it (their ids). Empty = every group that has reminders on.
    groupIds: { type: [String], default: [] },
    // When to remind, as { daysBefore, hour } (church time). Empty = each group's own reminder times.
    remindAt: {
      type: [new mongoose.Schema({ daysBefore: { type: Number, min: 0, max: 30, required: true }, hour: { type: Number, min: 0, max: 23, required: true } }, { _id: false })],
      default: [],
    },
    // The wording of the SMS invitations for this event: the invitation itself, the evening-before reminder and the morning-of
    // reminder. {name} {title} {day} {when} {time} {location} {from} {church} are filled in. Empty = the bot's standard wording.
    sms: {
      type: new mongoose.Schema(
        { invite: { type: String, default: '', maxlength: 320 }, dayBefore: { type: String, default: '', maxlength: 320 }, sameDay: { type: String, default: '', maxlength: 320 } },
        { _id: false }
      ),
      default: () => ({}),
    },
    // People who told the bot they're coming. `key` is who they are on WhatsApp (so saying it twice doesn't count twice).
    // `day` is which occurrence (YYYY-MM-DD) for a weekly service.
    attending: {
      type: [new mongoose.Schema({ key: { type: String, required: true }, name: { type: String, default: '' }, day: { type: String, default: '' }, at: { type: Date, default: Date.now } }, { _id: false })],
      default: [],
    },
  },
  { timestamps: true }
);

export const ChurchEvent = mongoose.model('ChurchEvent', eventSchema);

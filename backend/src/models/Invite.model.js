import mongoose from 'mongoose';

// "Please remind these people about Sunday service": an admin tags the bot in a group with some phone numbers. The bot asks
// whether to personalise the texts with names, then schedules SMS invitations and reminders for each number.
const contactSchema = new mongoose.Schema({ phone: { type: String, required: true }, name: { type: String, default: '' } }, { _id: false });

const invitePlanSchema = new mongoose.Schema(
  {
    groupId: { type: String, required: true, index: true },
    requesterKey: { type: String, required: true, index: true }, // who asked (phone digits or 'lid:...')
    requesterJid: { type: String, default: '' }, // how to tag them
    requesterName: { type: String, default: '' },
    eventId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChurchEvent', default: null },
    day: { type: String, required: true }, // the occurrence, YYYY-MM-DD (church time)
    title: { type: String, required: true },
    when: { type: String, default: '' }, // "Sunday, 30 November · 8am"
    time: { type: String, default: '' },
    location: { type: String, default: '' },
    contacts: { type: [contactSchema], default: [] },
    // Set by a group admin only: "everyone" = every member of the group whose number WhatsApp shows (the bot asks them to confirm
    // before scheduling), `custom` = the time they asked for ("send it at 3pm"): which text, what time, optionally which day.
    everyone: { type: Boolean, default: false },
    custom: {
      type: new mongoose.Schema({ kind: { type: String, enum: ['invite', 'dayBefore', 'sameDay'] }, hour: Number, minute: { type: Number, default: 0 }, day: { type: String, default: '' } }, { _id: false }),
      default: undefined,
    },
    // The event's SMS wording when the plan was made (so editing the event later doesn't change texts already planned).
    templates: {
      type: new mongoose.Schema({ invite: { type: String, default: '' }, dayBefore: { type: String, default: '' }, sameDay: { type: String, default: '' } }, { _id: false }),
      default: undefined,
    },
    state: { type: String, enum: ['asking', 'scheduled', 'cancelled'], default: 'asking', index: true },
    messageCount: { type: Number, default: 0 },
    expiresAt: { type: Date, default: null }, // an 'asking' plan nobody answered
  },
  { timestamps: true }
);
invitePlanSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0, partialFilterExpression: { state: 'asking' } });

const inviteSmsSchema = new mongoose.Schema(
  {
    plan: { type: mongoose.Schema.Types.ObjectId, ref: 'InvitePlan', required: true, index: true },
    kind: { type: String, enum: ['invite', 'dayBefore', 'sameDay'], required: true },
    to: { type: String, required: true },
    name: { type: String, default: '' },
    text: { type: String, required: true },
    sendAt: { type: Date, required: true, index: true },
    status: { type: String, enum: ['pending', 'sending', 'sent', 'failed', 'cancelled'], default: 'pending', index: true },
    batch: { type: String, default: '' }, // set while a group of identical texts is being sent in one request
    attempts: { type: Number, default: 0 },
    error: { type: String, default: '' },
    sentAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const InvitePlan = mongoose.model('InvitePlan', invitePlanSchema);
export const InviteSms = mongoose.model('InviteSms', inviteSmsSchema);

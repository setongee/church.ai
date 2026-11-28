import mongoose from 'mongoose';

// Something coming up at church (a retreat, a youth night, a conference...). Regular services stay in Services; this is for
// everything else the bot should be able to tell people about, remind them of, and take "I'll be there" for.
const eventSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    date: { type: Date, required: true, index: true },
    // Free text for the time ("5pm", "9am – 2pm"): the date above is only used for the day.
    time: { type: String, default: '', trim: true, maxlength: 60 },
    location: { type: String, default: '', trim: true, maxlength: 160 },
    description: { type: String, default: '', maxlength: 1500 },
    // People who told the bot they're coming. `key` is who they are on WhatsApp (so saying it twice doesn't count twice).
    attending: {
      type: [new mongoose.Schema({ key: { type: String, required: true }, name: { type: String, default: '' }, at: { type: Date, default: Date.now } }, { _id: false })],
      default: [],
    },
  },
  { timestamps: true }
);

export const ChurchEvent = mongoose.model('ChurchEvent', eventSchema);

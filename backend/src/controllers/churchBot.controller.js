import mongoose from 'mongoose';
import { getBotConfig } from '../models/ChurchBot.model.js';
import { ChurchEvent } from '../models/ChurchEvent.model.js';
import { ChurchMember } from '../models/ChurchMember.model.js';
import { respond } from '../services/churchBot.service.js';

const bad = (message, status = 400) => Object.assign(new Error(message), { status });
const str = (v, max) => String(v ?? '').trim().slice(0, max);
const hour = (v, fallback, max = 23) => (Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= max ? Number(v) : fallback);
const id = (req) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw bad('Not found.', 404);
  return req.params.id;
};
// Dates are stored as noon UTC of the day, the same as services, so they never slip a day across time zones.
const day = (v) => {
  const d = new Date(`${String(v ?? '').slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) throw bad('Pick a date for the event.');
  return d;
};

// ---- settings ----------------------------------------------------------------------------------------------------------------

const shapeConfig = (c) => ({ enabled: c.enabled, churchName: c.churchName, groups: c.groups.map((g) => ({ id: g.id, name: g.name })), about: c.about, reminders: c.reminders, birthdays: c.birthdays });

export async function getSettings(req, res) {
  res.json(shapeConfig(await getBotConfig()));
}

export async function updateSettings(req, res) {
  const b = req.body ?? {};
  const c = await getBotConfig();
  if (b.enabled !== undefined) c.enabled = Boolean(b.enabled);
  if (b.churchName !== undefined) c.churchName = str(b.churchName, 80);
  if (b.about !== undefined) c.about = str(b.about, 6000);
  if (Array.isArray(b.groups)) {
    const seen = new Set();
    c.groups = b.groups.filter((g) => /@g\.us$/.test(g?.id || '') && !seen.has(g.id) && seen.add(g.id)).slice(0, 30).map((g) => ({ id: g.id, name: str(g.name, 100) }));
  }
  if (b.reminders) {
    const r = b.reminders;
    Object.assign(c.reminders, {
      enabled: r.enabled === undefined ? c.reminders.enabled : Boolean(r.enabled),
      groupId: r.groupId === undefined ? c.reminders.groupId : /@g\.us$/.test(r.groupId || '') ? r.groupId : '',
      hour: hour(r.hour, c.reminders.hour),
      sameDayHour: hour(r.sameDayHour, c.reminders.sameDayHour, 19),
      dayBefore: r.dayBefore === undefined ? c.reminders.dayBefore : Boolean(r.dayBefore),
      sameDay: r.sameDay === undefined ? c.reminders.sameDay : Boolean(r.sameDay),
    });
  }
  if (b.birthdays) {
    const r = b.birthdays;
    Object.assign(c.birthdays, {
      enabled: r.enabled === undefined ? c.birthdays.enabled : Boolean(r.enabled),
      groupId: r.groupId === undefined ? c.birthdays.groupId : /@g\.us$/.test(r.groupId || '') ? r.groupId : '',
      hour: hour(r.hour, c.birthdays.hour),
      poster: r.poster === undefined ? c.birthdays.poster : Boolean(r.poster),
    });
  }
  await c.save();
  res.json(shapeConfig(c));
}

// ---- events ------------------------------------------------------------------------------------------------------------------

const shapeEvent = (e) => ({ id: String(e._id), title: e.title, date: new Date(e.date).toISOString().slice(0, 10), time: e.time, location: e.location, description: e.description, attending: e.attending.map((p) => p.name || 'Someone') });

export async function listEvents(req, res) {
  // Everything from the last two weeks onwards: past events fall away on their own.
  const since = new Date(Date.now() - 14 * 86400000);
  res.json((await ChurchEvent.find({ date: { $gte: since } }).sort({ date: 1 }).lean()).map(shapeEvent));
}

function eventFields(b, creating) {
  const out = {};
  if (creating || b.title !== undefined) {
    out.title = str(b.title, 120);
    if (!out.title) throw bad('Give the event a name.');
  }
  if (creating || b.date !== undefined) out.date = day(b.date);
  if (b.time !== undefined) out.time = str(b.time, 60);
  if (b.location !== undefined) out.location = str(b.location, 160);
  if (b.description !== undefined) out.description = str(b.description, 1500);
  return out;
}

export async function createEvent(req, res) {
  res.status(201).json(shapeEvent(await ChurchEvent.create(eventFields(req.body ?? {}, true))));
}

export async function updateEvent(req, res) {
  const e = await ChurchEvent.findByIdAndUpdate(id(req), eventFields(req.body ?? {}, false), { new: true });
  if (!e) throw bad('Not found.', 404);
  res.json(shapeEvent(e));
}

export async function deleteEvent(req, res) {
  if (!(await ChurchEvent.findByIdAndDelete(id(req)))) throw bad('Not found.', 404);
  res.json({ ok: true });
}

// ---- members' birthdays --------------------------------------------------------------------------------------------------------

const shapeMember = (m) => ({ id: String(m._id), name: m.name, month: m.month, day: m.day, hasNumber: /^\d{6,}$/.test(m.key) });

export async function listMembers(req, res) {
  res.json((await ChurchMember.find().sort({ month: 1, day: 1, name: 1 }).lean()).map(shapeMember));
}

function memberFields(b, creating) {
  const out = {};
  if (creating || b.name !== undefined) {
    out.name = str(b.name, 80);
    if (!out.name) throw bad('Give the person’s name.');
  }
  if (creating || b.month !== undefined || b.day !== undefined) {
    const month = Number(b.month);
    const d = Number(b.day);
    const max = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
    if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(d) || d < 1 || d > max) throw bad('That isn’t a real birthday.');
    Object.assign(out, { month, day: d });
  }
  // A phone number lets the bot tag them in the wish. Digits only, with the country code (e.g. 2348012345678).
  if (b.phone !== undefined) {
    const digits = String(b.phone).replace(/\D/g, '');
    if (digits && (digits.length < 8 || digits.length > 15)) throw bad('Use the full number with the country code, e.g. 2348012345678.');
    out.key = digits;
  }
  return out;
}

export async function createMember(req, res) {
  res.status(201).json(shapeMember(await ChurchMember.create(memberFields(req.body ?? {}, true))));
}

export async function updateMember(req, res) {
  const m = await ChurchMember.findByIdAndUpdate(id(req), memberFields(req.body ?? {}, false), { new: true });
  if (!m) throw bad('Not found.', 404);
  res.json(shapeMember(m));
}

export async function deleteMember(req, res) {
  if (!(await ChurchMember.findByIdAndDelete(id(req)))) throw bad('Not found.', 404);
  res.json({ ok: true });
}

// "Try it": what the bot would say to this message, without posting or saving anything.
export async function ask(req, res) {
  const text = str(req.body?.text, 500);
  if (!text) throw bad('Type a message first.');
  const r = await respond({ text, senderName: str(req.body?.name, 60) || req.user?.name || 'Member', dry: true });
  res.json({ reply: r.reply, action: r.action, birthday: r.birthday ?? null, image: r.image ? `data:image/png;base64,${r.image.toString('base64')}` : null });
}

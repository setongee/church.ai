import crypto from 'crypto';
import fs from 'fs';
import mongoose from 'mongoose';
import { findGroup, getBotConfig } from '../models/ChurchBot.model.js';
import { BotMessage } from '../models/BotMessage.model.js';
import { BotNote } from '../models/BotNote.model.js';
import { BotPerson } from '../models/BotPerson.model.js';
import { ChurchEvent } from '../models/ChurchEvent.model.js';
import { ChurchMember } from '../models/ChurchMember.model.js';
import { InvitePlan, InviteSms } from '../models/Invite.model.js';
import { forgetConfig, respond } from '../services/churchBot.service.js';
import { describeActions } from '../services/churchCommands.service.js';
import { digitsOf } from '../services/churchPeople.js';
import { io } from '../services/churchIo.js';
import { cancelPlan, memberDigits } from '../services/churchInvite.service.js';
import { cancelMessage, kindOf, pushNow } from '../services/churchPush.service.js';
import { going, nextOccurrence } from '../services/churchSchedule.js';
import { dayOf, localDay } from '../services/churchTime.js';

const bad = (message, status = 400) => Object.assign(new Error(message), { status });
const str = (v, max) => String(v ?? '').trim().slice(0, max);
const hour = (v, fallback, max = 23) => (Number.isInteger(Number(v)) && v !== '' && v !== null && Number(v) >= 0 && Number(v) <= max ? Number(v) : fallback);
const flag = (v, fallback) => (v === undefined ? fallback : Boolean(v));
const id = (req) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw bad('Not found.', 404);
  return req.params.id;
};
// Dates are stored as noon UTC of the day, the same as services, so they never slip a day across time zones.
const day = (v) => {
  const d = new Date(`${String(v ?? '').slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) throw bad('Pick a date.');
  return d;
};

// ---- settings ----------------------------------------------------------------------------------------------------------------

const shapeGroup = (g) => ({
  id: g.id,
  name: g.name,
  enabled: g.enabled,
  style: g.style,
  about: g.about,
  reminders: { enabled: g.reminders.enabled, hour: g.reminders.hour, sameDayHour: g.reminders.sameDayHour, dayBefore: g.reminders.dayBefore, sameDay: g.reminders.sameDay, image: g.reminders.image, note: g.reminders.note },
  birthdays: { enabled: g.birthdays.enabled, hour: g.birthdays.hour, poster: g.birthdays.poster },
  pausedUntil: g.pausedUntil && g.pausedUntil > new Date() ? g.pausedUntil.toISOString() : null,
});

const shapeRef = (r) => ({ name: r?.name || '', phone: r?.phone || '', jid: r?.jid || '' });
const shapeConfig = (c) => ({
  enabled: c.enabled,
  churchName: c.churchName,
  botName: c.botName || '',
  people: (c.people || []).map((p) => ({ id: p.id, name: p.name, phone: p.phone, jid: p.jid, role: p.role })),
  departments: (c.departments || []).map((d) => ({ id: d.id, name: d.name, covers: d.covers, contact: shapeRef(d.contact), accountable: shapeRef(d.accountable) })),
  about: c.about,
  groups: c.groups.map(shapeGroup),
  sms: { firstHour: c.sms.firstHour, dayBeforeHour: c.sms.dayBeforeHour, sameDayHour: c.sms.sameDayHour },
});

export async function getSettings(req, res) {
  res.json(shapeConfig(await getBotConfig()));
}

// One group's settings from the request, over what it had before (a field left out keeps its value).
function groupFrom(g, old) {
  const r = g.reminders ?? {};
  const b = g.birthdays ?? {};
  const or = old?.reminders ?? {};
  const ob = old?.birthdays ?? {};
  return {
    id: g.id,
    name: g.name === undefined ? old?.name ?? '' : str(g.name, 100),
    enabled: flag(g.enabled, old?.enabled ?? true),
    style: g.style === undefined ? old?.style ?? '' : str(g.style, 800),
    about: g.about === undefined ? old?.about ?? '' : str(g.about, 3000),
    reminders: {
      enabled: flag(r.enabled, or.enabled ?? false),
      hour: hour(r.hour, or.hour ?? 18),
      sameDayHour: hour(r.sameDayHour, or.sameDayHour ?? 7, 19),
      dayBefore: flag(r.dayBefore, or.dayBefore ?? true),
      sameDay: flag(r.sameDay, or.sameDay ?? true),
      image: flag(r.image, or.image ?? true),
      note: r.note === undefined ? or.note ?? '' : str(r.note, 300),
    },
    birthdays: { enabled: flag(b.enabled, ob.enabled ?? false), hour: hour(b.hour, ob.hour ?? 8), poster: flag(b.poster, ob.poster ?? true) },
    pausedUntil: g.pausedUntil === null ? null : old?.pausedUntil ?? null, // the page can only switch a pause off; a pastor or the admin sets it in the group
  };
}

const JID = /^\d{5,20}(:\d+)?@(s\.whatsapp\.net|lid)$/;
// Someone by WhatsApp number and/or the hidden id a group may show instead. Needs at least one of them.
function refFrom(r) {
  const phone = memberDigits(r?.phone) || '';
  const jid = JID.test(String(r?.jid || '')) ? String(r.jid) : '';
  return { name: str(r?.name, 80), phone, jid };
}
const hasWay = (r) => Boolean(r.phone || r.jid);

function peopleFrom(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : [])
    .map((p) => ({ id: str(p?.id, 60) || crypto.randomUUID(), role: p?.role === 'pastor' ? 'pastor' : 'admin', ...refFrom(p) }))
    .filter((p) => hasWay(p) && !seen.has(p.phone || p.jid) && seen.add(p.phone || p.jid))
    .slice(0, 12);
}

function departmentsFrom(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : [])
    .map((d) => ({ id: str(d?.id, 60) || crypto.randomUUID(), name: str(d?.name, 60), covers: str(d?.covers, 400), contact: refFrom(d?.contact), accountable: refFrom(d?.accountable) }))
    .filter((d) => d.name && !seen.has(d.name.toLowerCase()) && seen.add(d.name.toLowerCase()))
    .slice(0, 20);
}

export async function updateSettings(req, res) {
  const b = req.body ?? {};
  const c = await getBotConfig();
  if (b.enabled !== undefined) c.enabled = Boolean(b.enabled);
  if (b.churchName !== undefined) c.churchName = str(b.churchName, 80);
  if (b.about !== undefined) c.about = str(b.about, 6000);
  const renamed = b.botName !== undefined && str(b.botName, 40) !== c.botName;
  if (b.botName !== undefined) c.botName = str(b.botName, 40);
  if (b.people !== undefined) c.people = peopleFrom(b.people);
  if (b.departments !== undefined) c.departments = departmentsFrom(b.departments);
  if (Array.isArray(b.groups)) {
    const seen = new Set();
    c.groups = b.groups
      .filter((g) => /@g\.us$/.test(g?.id || '') && !seen.has(g.id) && seen.add(g.id))
      .slice(0, 30)
      .map((g) => groupFrom(g, findGroup(c, g.id)));
  }
  if (b.sms) {
    c.sms.firstHour = hour(b.sms.firstHour, c.sms.firstHour, 20);
    c.sms.dayBeforeHour = hour(b.sms.dayBeforeHour, c.sms.dayBeforeHour, 20);
    c.sms.sameDayHour = hour(b.sms.sameDayHour, c.sms.sameDayHour, 19);
  }
  await c.save();
  forgetConfig();
  const out = shapeConfig(c);
  // "Also use it as the WhatsApp name": best effort, and the page is told if WhatsApp said no.
  if (b.syncProfileName === true && c.botName && (renamed || b.forceProfileName === true)) {
    try {
      await io.setProfileName(c.botName);
    } catch (err) {
      out.warning = `Saved, but I couldn’t change the WhatsApp profile name (${err.message}). You can change it on the phone: WhatsApp → Settings → Profile.`;
    }
  }
  res.json(out);
}

// ---- services and events -------------------------------------------------------------------------------------------------------

// Events saved before services could repeat have none of the newer fields, so every one is read with a fallback.
function shapeEvent(doc) {
  const e = typeof doc.toObject === 'function' ? doc.toObject() : doc; // create/update hand us a document, the list plain records
  const item = { ...e, repeat: e.repeat || 'none', attending: e.attending || [] };
  const next = nextOccurrence(item, localDay());
  const o = { item, weekly: item.repeat === 'weekly', day: next };
  return {
    id: String(e._id),
    title: e.title,
    kind: e.kind || 'event',
    repeat: item.repeat,
    date: dayOf(e.date),
    endsOn: e.endsOn ? dayOf(e.endsOn) : '',
    nextDay: next || '',
    time: e.time || '',
    location: e.location || '',
    description: e.description || '',
    groupIds: e.groupIds || [],
    remindAt: (e.remindAt || []).map((s) => ({ daysBefore: s.daysBefore, hour: s.hour })),
    sms: { invite: e.sms?.invite || '', dayBefore: e.sms?.dayBefore || '', sameDay: e.sms?.sameDay || '' },
    attending: next ? going(o).map((p) => p.name || 'Someone') : [],
  };
}

export async function listEvents(req, res) {
  // Repeating ones until they end; one-offs from the last two weeks onwards: past events fall away on their own.
  const since = new Date(Date.now() - 14 * 86400000);
  const items = await ChurchEvent.find({ $or: [{ repeat: 'weekly', $or: [{ endsOn: null }, { endsOn: { $gte: since } }] }, { date: { $gte: since } }] }).lean();
  res.json(items.map(shapeEvent).sort((a, b) => (a.nextDay || a.date).localeCompare(b.nextDay || b.date) || a.title.localeCompare(b.title)));
}

function eventFields(b, creating) {
  const out = {};
  if (creating || b.title !== undefined) {
    out.title = str(b.title, 120);
    if (!out.title) throw bad('Give it a name.');
  }
  if (creating || b.date !== undefined) out.date = day(b.date);
  if (b.kind !== undefined) out.kind = b.kind === 'service' ? 'service' : 'event';
  if (b.repeat !== undefined) out.repeat = b.repeat === 'weekly' ? 'weekly' : 'none';
  if (b.endsOn !== undefined) out.endsOn = b.endsOn ? day(b.endsOn) : null;
  if (b.time !== undefined) out.time = str(b.time, 60);
  if (b.location !== undefined) out.location = str(b.location, 160);
  if (b.description !== undefined) out.description = str(b.description, 1500);
  if (b.groupIds !== undefined) out.groupIds = [...new Set((Array.isArray(b.groupIds) ? b.groupIds : []).filter((g) => /@g\.us$/.test(g || '')))].slice(0, 30);
  if (b.remindAt !== undefined) {
    const seen = new Set();
    out.remindAt = (Array.isArray(b.remindAt) ? b.remindAt : [])
      .map((s) => ({ daysBefore: Number(s?.daysBefore), hour: Number(s?.hour) }))
      .filter((s) => Number.isInteger(s.daysBefore) && s.daysBefore >= 0 && s.daysBefore <= 30 && Number.isInteger(s.hour) && s.hour >= 0 && s.hour <= 23)
      .filter((s) => !seen.has(`${s.daysBefore}:${s.hour}`) && seen.add(`${s.daysBefore}:${s.hour}`))
      .slice(0, 6);
  }
  if (b.sms !== undefined) {
    const t = b.sms && typeof b.sms === 'object' ? b.sms : {};
    out.sms = { invite: str(t.invite, 320), dayBefore: str(t.dayBefore, 320), sameDay: str(t.sameDay, 320) };
  }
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

// "Try it": what the bot would say to this message in a group, without posting or saving anything.
export async function ask(req, res) {
  const text = str(req.body?.text, 500);
  if (!text) throw bad('Type a message first.');
  const config = await getBotConfig();
  const group = req.body?.groupId ? findGroup(config, req.body.groupId) : null;
  const role = ['pastor', 'admin'].includes(req.body?.as) ? req.body.as : 'member';
  const r = await respond({ text, senderName: str(req.body?.name, 60) || req.user?.name || 'Member', group, role, dry: true });
  const extra = r.action === 'command' ? `${r.reply ? '\n\n' : ''}(In the group the bot would: ${describeActions(r.actions)}.)` : r.action === 'teach' ? `\n\n(It would remember: “${r.note}”.)` : '';
  const reply = r.action === 'invite' ? `${r.reply}\n\n(${r.everyone ? `In the group, if the sender is a group admin I would list the members I can text and ask for a yes` : `In the group I would now ask about names for ${r.contacts.length} number${r.contacts.length === 1 ? '' : 's'}`}${r.sendAt ? `, using the time asked for (admins only)` : ''}, then schedule texts for ${r.event.title}.)` : `${r.reply}${extra}`;
  res.json({ reply, action: r.action, birthday: r.birthday ?? null, image: r.image ? `data:image/png;base64,${r.image.toString('base64')}` : null });
}

// ---- who is in a group ---------------------------------------------------------------------------------------------------------

export async function groupMembers(req, res) {
  const members = await io.members(req.params.groupId);
  const withNumber = members.filter((m) => m.phone);
  const keyOf = (m) => (m.phone ? m.phone : `lid:${digitsOf(m.jid)}`);
  const [known, seen] = await Promise.all([
    ChurchMember.find({ key: { $in: withNumber.map((m) => m.phone) } }).select('key name').lean(),
    BotPerson.find({ key: { $in: members.map(keyOf) } }).select('key name').lean(),
  ]);
  const names = new Map([...seen.map((k) => [k.key, k.name]), ...known.map((k) => [k.key, k.name])]);
  res.json({
    total: members.length,
    hidden: members.length - withNumber.length, // members whose number WhatsApp doesn't show: they can still be tagged
    // Everyone, so a pastor or contact can be chosen even when their number is hidden. `name` is what the bot has seen them called.
    members: members
      .map((m) => ({ jid: m.jid, phone: m.phone, name: names.get(keyOf(m)) || '', admin: m.admin }))
      .sort((a, b) => (a.name || '~').localeCompare(b.name || '~') || (a.phone || '~').localeCompare(b.phone || '~')),
  });
}

// ---- what the leaders told the bot ---------------------------------------------------------------------------------------------

const shapeNote = (n) => ({ id: String(n._id), text: n.text, role: n.role, byName: n.byName, active: n.active, createdAt: n.createdAt });

export async function listNotes(req, res) {
  res.json((await BotNote.find().sort({ createdAt: -1 }).limit(100).lean()).map(shapeNote));
}

export async function createNote(req, res) {
  const text = str(req.body?.text, 400);
  if (!text) throw bad('Write what the bot should remember.');
  const note = await BotNote.create({ text, role: req.body?.role === 'pastor' ? 'pastor' : 'admin', byName: str(req.body?.byName, 80) || req.user?.name || '' });
  res.status(201).json(shapeNote(note));
}

export async function updateNote(req, res) {
  const patch = {};
  if (req.body?.active !== undefined) patch.active = Boolean(req.body.active);
  if (req.body?.text !== undefined) {
    patch.text = str(req.body.text, 400);
    if (!patch.text) throw bad('A note can’t be empty. Delete it instead.');
  }
  const n = await BotNote.findByIdAndUpdate(id(req), patch, { new: true });
  if (!n) throw bad('Not found.', 404);
  res.json(shapeNote(n));
}

export async function deleteNote(req, res) {
  if (!(await BotNote.findByIdAndDelete(id(req)))) throw bad('Not found.', 404);
  res.json({ ok: true });
}

// ---- pushing messages to a group -----------------------------------------------------------------------------------------------

const shapeMessage = (m) => ({
  id: String(m._id),
  groupId: m.groupId,
  groupName: m.groupName,
  text: m.text,
  files: m.files.map((f) => f.name),
  target: m.target,
  numbers: m.numbers,
  sendAt: m.sendAt,
  repeat: m.repeat,
  status: m.status,
  sentAt: m.sentAt,
  error: m.error,
});

export async function listMessages(req, res) {
  const docs = await BotMessage.find({ status: { $ne: 'cancelled' } }).sort({ sendAt: -1 }).limit(40).lean();
  // Waiting ones first, soonest first; then what has been sent, newest first.
  const waiting = docs.filter((d) => d.status === 'scheduled' || d.status === 'sending').sort((a, b) => a.sendAt - b.sendAt);
  res.json([...waiting, ...docs.filter((d) => !waiting.includes(d))].map(shapeMessage));
}

const dropFiles = (files) => files.forEach((f) => fs.promises.rm(f.path, { force: true }).catch(() => {}));

export async function pushMessage(req, res) {
  const b = req.body ?? {};
  const files = (req.files ?? []).map((f) => ({ path: f.path, name: f.originalname, mimetype: f.mimetype, kind: kindOf(f.mimetype) }));
  try {
    const groupId = str(b.groupId, 100);
    if (!/@g\.us$/.test(groupId)) throw bad('Pick a WhatsApp group first.');
    const text = str(b.text, 4000);
    if (!text && !files.length) throw bad('Write a message or attach a file.');
    const target = ['all', 'numbers'].includes(b.target) ? b.target : 'none';
    let numbers = [];
    if (target === 'numbers') {
      try {
        numbers = Array.isArray(b.numbers) ? b.numbers : JSON.parse(b.numbers);
      } catch {
        numbers = String(b.numbers ?? '').split(/[,\s]+/);
      }
      numbers = [...new Set(numbers.map(memberDigits).filter(Boolean))];
      if (!numbers.length) throw bad('Choose at least one number to tag.');
    }
    const sendAt = b.sendAt ? new Date(b.sendAt) : null;
    if (sendAt && Number.isNaN(sendAt.getTime())) throw bad('That time isn’t valid.');
    const later = Boolean(sendAt && sendAt.getTime() > Date.now() + 30_000);
    const config = await getBotConfig();
    const doc = await BotMessage.create({
      groupId,
      groupName: str(b.groupName, 100) || findGroup(config, groupId)?.name || '',
      text,
      files,
      target,
      numbers,
      sendAt: later ? sendAt : new Date(),
      repeat: later && b.repeat === 'weekly' ? 'weekly' : 'none',
      status: later ? 'scheduled' : 'sending',
      createdBy: req.user?._id,
    });
    if (later) return res.status(201).json(shapeMessage(doc));
    try {
      await pushNow({ groupId, text, files, target, numbers });
      doc.status = 'sent';
      doc.sentAt = new Date();
      doc.files = [];
      await doc.save();
      dropFiles(files);
      res.json(shapeMessage(doc));
    } catch (err) {
      doc.status = 'failed';
      doc.error = String(err.message).slice(0, 300);
      doc.files = [];
      await doc.save();
      dropFiles(files);
      throw err;
    }
  } catch (err) {
    if (!err.status || err.status === 400) dropFiles(files); // nothing was kept: don't leave the uploads behind
    throw err;
  }
}

export async function removeMessage(req, res) {
  const doc = await BotMessage.findById(id(req));
  if (!doc) throw bad('Not found.', 404);
  if (doc.status === 'sending') throw bad('It’s being sent right now.', 409);
  if (doc.status === 'scheduled' || doc.status === 'failed') await cancelMessage(doc._id);
  else await BotMessage.deleteOne({ _id: doc._id });
  res.json({ ok: true });
}

// ---- invitations the bot is texting --------------------------------------------------------------------------------------------

export async function listInvites(req, res) {
  const plans = await InvitePlan.find({ state: { $in: ['asking', 'scheduled'] } }).sort({ createdAt: -1 }).limit(30).lean();
  const rows = await InviteSms.aggregate([{ $match: { plan: { $in: plans.map((p) => p._id) } } }, { $group: { _id: { plan: '$plan', status: '$status' }, n: { $sum: 1 }, next: { $min: '$sendAt' } } }]);
  res.json(
    plans.map((p) => {
      const mine = rows.filter((r) => String(r._id.plan) === String(p._id));
      const count = (s) => mine.find((r) => r._id.status === s)?.n ?? 0;
      return {
        id: String(p._id),
        title: p.title,
        when: p.when,
        requester: p.requesterName,
        state: p.state,
        contacts: p.contacts.map((c) => ({ phone: c.phone, name: c.name })),
        sms: { pending: count('pending'), sent: count('sent'), failed: count('failed'), cancelled: count('cancelled') },
        next: mine.find((r) => r._id.status === 'pending')?.next ?? null,
        createdAt: p.createdAt,
      };
    })
  );
}

export async function cancelInvite(req, res) {
  if (!(await cancelPlan(id(req)))) throw bad('Not found.', 404);
  res.json({ ok: true });
}

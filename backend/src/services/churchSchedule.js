import fs from 'fs';
import path from 'path';
import { ContentItem } from '../models/ContentItem.model.js';
import { PostUpload } from '../models/PostUpload.model.js';
import { addDays, dayOf, localDay, weekdayOf, WEEKDAYS } from './churchTime.js';
import { POST_DIR } from './postUpload.service.js';

// Which days an event or service happens on. A weekly one repeats on the weekday of its first date until `endsOn`.

export function occursOn(item, day) {
  const start = dayOf(item.date);
  if (item.repeat !== 'weekly') return start === day;
  if (day < start) return false;
  if (item.endsOn && day > dayOf(item.endsOn)) return false;
  return weekdayOf(day) === weekdayOf(start);
}

// The first day on or after `fromDay` it happens on, or null.
export function nextOccurrence(item, fromDay) {
  const start = dayOf(item.date);
  if (item.repeat !== 'weekly') return start >= fromDay ? start : null;
  let d = start > fromDay ? start : fromDay;
  for (let i = 0; i < 7 && weekdayOf(d) !== weekdayOf(start); i++) d = addDays(d, 1);
  return item.endsOn && d > dayOf(item.endsOn) ? null : d;
}

const forGroup = (item, groupId) => !groupId || !item.groupIds?.length || item.groupIds.includes(groupId);

// What is coming up, soonest first, as occurrences the bot (and its AI) can point at by `ref`.
export function upcoming(items, fromDay, { groupId = '', perItem = 3, limit = 12 } = {}) {
  const out = [];
  for (const item of items) {
    if (!forGroup(item, groupId)) continue;
    let d = nextOccurrence(item, fromDay);
    for (let i = 0; d && i < (item.repeat === 'weekly' ? perItem : 1); i++) {
      out.push({ id: String(item._id), ref: `${item._id}:${d}`, day: d, title: item.title, kind: item.kind, time: item.time, location: item.location, description: item.description, weekly: item.repeat === 'weekly', item });
      d = nextOccurrence(item, addDays(d, 1));
    }
  }
  return out.sort((a, b) => a.day.localeCompare(b.day) || a.title.localeCompare(b.title)).slice(0, limit);
}

// How many said they're coming to this occurrence.
export const going = (o) => o.item.attending.filter((a) => o.weekly ? a.day === o.day : true);

export const describeRepeat = (item) => (item.repeat === 'weekly' ? `every ${WEEKDAYS[weekdayOf(dayOf(item.date))]}` : '');

// The picture planned on the content calendar for `day` (church time): a calendar item scheduled that day with a ready picture
// attached. When there are several, the one whose title or theme names the service (or its weekday) wins, otherwise the
// earliest. Returns { file, title } or null.
const FILLER = new Set(['service', 'services', 'church', 'with', 'the', 'and', 'for']);
export async function calendarImageFor(day, serviceName) {
  const from = new Date(`${addDays(day, -1)}T00:00:00Z`);
  const to = new Date(`${addDays(day, 2)}T00:00:00Z`);
  const items = (await ContentItem.find({ scheduledAt: { $gte: from, $lt: to }, upload: { $ne: null }, status: { $ne: 'failed' } }).sort({ scheduledAt: 1 }).lean()).filter((i) => localDay(i.scheduledAt) === day);
  if (!items.length) return null;
  const uploads = await PostUpload.find({ _id: { $in: items.map((i) => i.upload) }, kind: 'image', status: 'ready' }).lean();
  const byId = new Map(uploads.map((u) => [String(u._id), u]));
  const candidates = items.map((item) => ({ item, upload: byId.get(String(item.upload)) })).filter((c) => c.upload?.mediaUrl);
  if (!candidates.length) return null;
  const words = [...String(serviceName).toLowerCase().split(/[^a-z]+/), WEEKDAYS[weekdayOf(day)].toLowerCase()].filter((w) => w.length >= 3 && !FILLER.has(w));
  const score = (c) => words.filter((w) => `${c.item.title} ${c.item.campaign}`.toLowerCase().includes(w)).length;
  const best = candidates.reduce((a, b) => (score(b) > score(a) ? b : a));
  const file = path.join(POST_DIR, path.basename(best.upload.mediaUrl));
  return fs.existsSync(file) ? { file, title: best.item.title } : null;
}

import { BotNote } from '../models/BotNote.model.js';
import { io } from './churchIo.js';
import { peopleForAi, tagOf } from './churchPeople.js';

// What a pastor or the admin can tell the bot to DO in the group ("apologise to the pastor", "announce that service starts at 10
// and pin it", "hold the reminders for a few days"). The AI only proposes actions from this fixed list; everything it proposes is
// checked here, and nothing runs unless the sender really is a pastor or the admin (decided by their WhatsApp number).
// Not here on purpose: deleting messages and removing people.

const MAX_ACTIONS = 4;
const txt = (v, max) => String(v ?? '').replace(/\s+\n/g, '\n').trim().slice(0, max);
// WhatsApp pins for 24 hours, 7 days or 30 days.
const pinSeconds = (days) => (Number(days) >= 30 ? 2592000 : Number(days) >= 7 ? 604800 : 86400);

// The AI's list of actions, cleaned: unknown ones dropped, text capped, people looked up by their p1/p2 ids.
export function checkActions(raw, config) {
  const byId = new Map(peopleForAi(config).map((p) => [p.id, p]));
  const out = [];
  for (const a of Array.isArray(raw) ? raw.slice(0, MAX_ACTIONS) : []) {
    const kind = String(a?.do || '');
    if (kind === 'say') {
      const text = txt(a.text, 600);
      const tags = [...new Set((Array.isArray(a.tag) ? a.tag : a.tag ? [a.tag] : []).map(String))].map((id) => byId.get(id)).filter(Boolean).slice(0, 4);
      if (text) out.push({ do: 'say', text, tags });
    } else if (kind === 'announce') {
      const text = txt(a.text, 800);
      if (text) out.push({ do: 'announce', text, everyone: a.everyone === true });
    } else if (kind === 'pin' || kind === 'unpin') {
      out.push({ do: kind, target: a.target === 'announce' && kind === 'pin' ? 'announce' : 'replied', days: [1, 7, 30].includes(Number(a.days)) ? Number(a.days) : 7 });
    } else if (kind === 'pause_reminders') {
      const days = Number(a.days);
      out.push({ do: 'pause_reminders', days: Number.isInteger(days) && days >= 1 && days <= 30 ? days : 3 });
    } else if (kind === 'resume_reminders') out.push({ do: 'resume_reminders' });
    else if (kind === 'remember') {
      const text = txt(a.text, 400);
      if (text) out.push({ do: 'remember', text });
    }
  }
  return out;
}

const PLAIN = {
  say: (a) => `post “${a.text.slice(0, 60)}${a.text.length > 60 ? '…' : ''}”${a.tags.length ? ` (tagging ${a.tags.map((t) => t.name).join(', ')})` : ''}`,
  announce: (a) => `announce “${a.text.slice(0, 60)}${a.text.length > 60 ? '…' : ''}”${a.everyone ? ' to everyone' : ''}`,
  pin: (a) => (a.target === 'announce' ? 'pin that announcement' : 'pin the message being replied to'),
  unpin: () => 'unpin the message being replied to',
  pause_reminders: (a) => `hold this group’s reminders for ${a.days} day${a.days === 1 ? '' : 's'}`,
  resume_reminders: () => 'start this group’s reminders again',
  remember: (a) => `remember “${a.text.slice(0, 60)}${a.text.length > 60 ? '…' : ''}”`,
};
export const describeActions = (actions) => actions.map((a) => PLAIN[a.do](a)).join('; ');

// Does the actions, in order. `ctx` = { config, group, groupId, m, role, post }. `post(groupId, content, quoted)` sends and returns
// the sent message. Returns { done: [...], failed: [...] } in plain words for the reply.
export async function runActions(actions, ctx) {
  const { config, group, groupId, m, role, post } = ctx;
  const done = [];
  const failed = [];
  let lastPosted = null;
  for (const a of actions) {
    try {
      if (a.do === 'say') {
        const tags = a.tags.map((t) => tagOf(t.person)).filter(Boolean);
        const lead = tags.length ? `${tags.map((t) => t.text).join(' ')} ` : '';
        lastPosted = await post(groupId, { text: `${lead}${a.text}`, mentions: tags.map((t) => t.jid) });
        done.push('said it');
      } else if (a.do === 'announce') {
        let mentions = [];
        let lead = '';
        if (a.everyone) {
          mentions = (await io.members(groupId)).map((x) => x.jid);
          lead = '@all ';
        }
        lastPosted = await post(groupId, { text: `${lead}${a.text}`, mentions });
        done.push('posted the announcement');
      } else if (a.do === 'pin' || a.do === 'unpin') {
        const key = a.target === 'announce' ? lastPosted?.key : m.quotedKey;
        if (!key?.id) {
          failed.push(a.do === 'pin' ? 'To pin a message, reply to it and tag me.' : 'To unpin a message, reply to it and tag me.');
          continue;
        }
        const target = { remoteJid: groupId, id: key.id, fromMe: Boolean(key.fromMe), ...(key.participant && !key.fromMe ? { participant: key.participant } : {}) };
        await post(groupId, a.do === 'pin' ? { pin: target, type: 1, time: pinSeconds(a.days) } : { pin: target, type: 2 });
        done.push(a.do === 'pin' ? 'pinned it' : 'unpinned it');
      } else if (a.do === 'pause_reminders') {
        group.pausedUntil = new Date(Date.now() + a.days * 86400000);
        await config.save();
        done.push(`paused this group’s reminders for ${a.days} day${a.days === 1 ? '' : 's'}`);
      } else if (a.do === 'resume_reminders') {
        group.pausedUntil = null;
        await config.save();
        done.push('turned this group’s reminders back on');
      } else if (a.do === 'remember') {
        await BotNote.create({ text: a.text, role, byName: m.senderName || '', byKey: m.senderKey || '', groupId });
        done.push('noted it');
      }
    } catch (err) {
      console.error('[church-bot] couldn’t do', a.do, err.message);
      failed.push(a.do === 'pin' || a.do === 'unpin' ? 'I couldn’t pin or unpin that. I may need to be a group admin to do it.' : `I couldn’t do one thing (${a.do}).`);
    }
  }
  return { done, failed };
}

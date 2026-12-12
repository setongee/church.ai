import { authHeaders, handleUnauthorized } from "./auth";
import type { SmsWording } from "./smsTemplate";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

async function req<T>(path: string, init?: RequestInit, json = true): Promise<T> {
  const res = await fetch(`${API_URL}/api/church-bot${path}`, { ...init, headers: { ...(json ? { "Content-Type": "application/json" } : {}), ...authHeaders() }, cache: "no-store" });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401) handleUnauthorized();
    throw new Error(body?.error || `Request failed (${res.status})`);
  }
  if (body === null) throw new Error("The server sent an unexpected answer. Refresh in a moment.");
  return body as T;
}
const send = <T>(method: string, path: string, body?: unknown) => req<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

export interface GroupReminders {
  enabled: boolean;
  hour: number;
  sameDayHour: number;
  dayBefore: boolean;
  sameDay: boolean;
  image: boolean;
  note: string;
}
export interface GroupBirthdays {
  enabled: boolean;
  hour: number;
  poster: boolean;
}
// Someone by how WhatsApp knows them: a number and/or the hidden id a group may show instead.
export interface PersonRef {
  name: string;
  phone: string;
  jid: string;
}
export interface BotPersonEntry extends PersonRef {
  id: string;
  role: "pastor" | "admin";
}
export interface BotDepartment {
  id: string;
  name: string;
  covers: string;
  contact: PersonRef;
  accountable: PersonRef;
}
export interface BotNote {
  id: string;
  text: string;
  role: "pastor" | "admin";
  byName: string;
  active: boolean;
  createdAt: string;
}
export interface BotGroup {
  id: string;
  name: string;
  enabled: boolean;
  style: string;
  about: string;
  reminders: GroupReminders;
  birthdays: GroupBirthdays;
  pausedUntil: string | null; // reminders held until then (set by a pastor or the admin in the group)
}
export interface BotSettings {
  enabled: boolean;
  churchName: string;
  botName: string;
  about: string;
  people: BotPersonEntry[];
  departments: BotDepartment[];
  groups: BotGroup[];
  sms: { firstHour: number; dayBeforeHour: number; sameDayHour: number };
  warning?: string; // after a save: something that didn’t work (for example the WhatsApp name)
}
export interface RemindAt {
  daysBefore: number;
  hour: number;
}
export interface BotEvent {
  id: string;
  title: string;
  kind: "event" | "service";
  repeat: "none" | "weekly";
  date: string; // YYYY-MM-DD (the first day for a weekly one)
  endsOn: string;
  nextDay: string;
  time: string;
  location: string;
  description: string;
  groupIds: string[];
  remindAt: RemindAt[];
  sms: SmsWording; // this event's own SMS wording ('' = the standard wording)
  attending: string[];
}
export type BotEventInput = Omit<BotEvent, "id" | "attending" | "nextDay">;
export interface BotMember {
  id: string;
  name: string;
  month: number;
  day: number;
  hasNumber: boolean;
}
export interface BotAnswer {
  reply: string;
  action: string;
  birthday: string | null;
  image: string | null;
}
export interface GroupMembers {
  total: number;
  hidden: number;
  members: { jid: string; phone: string; name: string; admin: boolean }[]; // phone is '' when WhatsApp hides it
}
export interface BotMessage {
  id: string;
  groupId: string;
  groupName: string;
  text: string;
  files: string[];
  target: "none" | "all" | "numbers";
  numbers: string[];
  sendAt: string;
  repeat: "none" | "weekly";
  status: "scheduled" | "sending" | "sent" | "failed";
  sentAt: string | null;
  error: string;
}
export interface BotInvite {
  id: string;
  title: string;
  when: string;
  requester: string;
  state: "asking" | "scheduled";
  contacts: { phone: string; name: string }[];
  sms: { pending: number; sent: number; failed: number; cancelled: number };
  next: string | null;
  createdAt: string;
}

export const getBotSettings = () => req<BotSettings>("/settings");
export const saveBotSettings = (s: Partial<BotSettings> & { syncProfileName?: boolean }) => send<BotSettings>("PUT", "/settings", s);
export const getBotEvents = () => req<BotEvent[]>("/events");
export const addBotEvent = (e: BotEventInput) => send<BotEvent>("POST", "/events", e);
export const updateBotEvent = (id: string, e: Partial<BotEventInput>) => send<BotEvent>("PATCH", `/events/${id}`, e);
export const deleteBotEvent = (id: string) => send<{ ok: boolean }>("DELETE", `/events/${id}`);
export const getBotMembers = () => req<BotMember[]>("/members");
export const addBotMember = (m: { name: string; month: number; day: number; phone?: string }) => send<BotMember>("POST", "/members", m);
export const deleteBotMember = (id: string) => send<{ ok: boolean }>("DELETE", `/members/${id}`);
export const askBot = (text: string, groupId?: string, name?: string, as?: "member" | "pastor" | "admin") => send<BotAnswer>("POST", "/ask", { text, groupId, name, as });
export const getBotNotes = () => req<BotNote[]>("/notes");
export const addBotNote = (n: { text: string; role: "pastor" | "admin"; byName?: string }) => send<BotNote>("POST", "/notes", n);
export const updateBotNote = (id: string, n: { active?: boolean; text?: string }) => send<BotNote>("PATCH", `/notes/${id}`, n);
export const deleteBotNote = (id: string) => send<{ ok: boolean }>("DELETE", `/notes/${id}`);
export const getGroupMembers = (groupId: string) => req<GroupMembers>(`/groups/${encodeURIComponent(groupId)}/members`);
export const getBotMessages = () => req<BotMessage[]>("/messages");
export const removeBotMessage = (id: string) => send<{ ok: boolean }>("DELETE", `/messages/${id}`);
export const getBotInvites = () => req<BotInvite[]>("/invites");
export const cancelBotInvite = (id: string) => send<{ ok: boolean }>("DELETE", `/invites/${id}`);

// Sends now (no sendAt) or schedules (sendAt in the future) a message with optional attachments.
export function pushBotMessage(m: { groupId: string; groupName: string; text: string; target: "none" | "all" | "numbers"; numbers: string[]; files: File[]; sendAt?: string; repeat?: "none" | "weekly" }) {
  const f = new FormData();
  f.set("groupId", m.groupId);
  f.set("groupName", m.groupName);
  f.set("text", m.text);
  f.set("target", m.target);
  f.set("numbers", JSON.stringify(m.numbers));
  if (m.sendAt) f.set("sendAt", m.sendAt);
  if (m.repeat) f.set("repeat", m.repeat);
  m.files.forEach((file) => f.append("files", file));
  return req<BotMessage>("/messages", { method: "POST", body: f }, false);
}

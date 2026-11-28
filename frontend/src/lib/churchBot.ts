import { authHeaders, handleUnauthorized } from "./auth";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}/api/church-bot${path}`, { ...init, headers: { "Content-Type": "application/json", ...authHeaders() }, cache: "no-store" });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401) handleUnauthorized();
    throw new Error(body?.error || `Request failed (${res.status})`);
  }
  if (body === null) throw new Error("The server sent an unexpected answer. Refresh in a moment.");
  return body as T;
}
const send = <T>(method: string, path: string, body?: unknown) => req<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

export interface BotGroup {
  id: string;
  name: string;
}
export interface BotSettings {
  enabled: boolean;
  churchName: string;
  groups: BotGroup[];
  about: string;
  reminders: { enabled: boolean; groupId: string; hour: number; sameDayHour: number; dayBefore: boolean; sameDay: boolean };
  birthdays: { enabled: boolean; groupId: string; hour: number; poster: boolean };
}
export interface BotEvent {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  time: string;
  location: string;
  description: string;
  attending: string[];
}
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

export const getBotSettings = () => req<BotSettings>("/settings");
export const saveBotSettings = (patch: Partial<Omit<BotSettings, "reminders" | "birthdays">> & { reminders?: Partial<BotSettings["reminders"]>; birthdays?: Partial<BotSettings["birthdays"]> }) => send<BotSettings>("PUT", "/settings", patch);
export const getBotEvents = () => req<BotEvent[]>("/events");
export const addBotEvent = (e: Omit<BotEvent, "id" | "attending">) => send<BotEvent>("POST", "/events", e);
export const deleteBotEvent = (id: string) => send<{ ok: boolean }>("DELETE", `/events/${id}`);
export const getBotMembers = () => req<BotMember[]>("/members");
export const addBotMember = (m: { name: string; month: number; day: number; phone?: string }) => send<BotMember>("POST", "/members", m);
export const deleteBotMember = (id: string) => send<{ ok: boolean }>("DELETE", `/members/${id}`);
export const askBot = (text: string, name?: string) => send<BotAnswer>("POST", "/ask", { text, name });

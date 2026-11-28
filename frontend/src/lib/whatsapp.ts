import { authHeaders, handleUnauthorized } from "./auth";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}/api/whatsapp${path}`, { ...init, headers: { "Content-Type": "application/json", ...authHeaders() }, cache: "no-store" });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) handleUnauthorized();
    throw new Error(body?.error || `Request failed (${res.status})`);
  }
  return body as T;
}

export interface WhatsappStatus {
  status: "disconnected" | "connecting" | "qr" | "connected";
  qr: string;
  number: string;
  error: string;
}
export interface WhatsappGroup {
  id: string;
  name: string;
  size: number;
}

export const whatsappStatus = () => req<WhatsappStatus>("/status");
export const whatsappConnect = () => req<WhatsappStatus>("/connect", { method: "POST" });
export const whatsappLogout = () => req<WhatsappStatus>("/logout", { method: "POST" });
export const whatsappGroups = () => req<WhatsappGroup[]>("/groups");
export const whatsappSend = (input: { groupId: string; text?: string; uploadId?: string }) => req<{ ok: boolean }>("/send", { method: "POST", body: JSON.stringify(input) });

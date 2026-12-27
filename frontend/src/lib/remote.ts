"use client";

// Remote control for Present: one presenter drives another presenter's screen, with that presenter's approval.
//
//   host    a presenter with Present open. Others can ask to control it; it answers Accept or Decline, and can disconnect them.
//   remote  a presenter that was accepted: everything it does in Present now lands on the host's screen, and it sees what the host
//           sees. Both work at the same time on the one display state the server keeps.
//
// The server does the work (backend/src/sockets/presentRemote.js). This keeps what the page needs to show: who is asking, who is
// connected, whether this device is a remote. It never sees anyone's secret device id.
import { useEffect, useSyncExternalStore } from "react";
import { getSocket } from "./socket";

export interface RemoteDevice {
  id: string;
  name: string;
  label: string;
  live: boolean; // something is on its screen
  outputs: number;
  remotes: number; // others already connected to it
  schedule: string; // the service it is running
}
export interface Roster {
  allow: boolean;
  hosts: { name: string; label: string }[];
  remotes: { id: string; name: string; label: string; since: number }[];
}
export interface IncomingAsk {
  id: string;
  from: { name: string; label: string };
  until: number;
}
export type OutgoingStatus = "waiting" | "accepted" | "declined" | "expired" | "busy" | "cancelled" | "error";
export interface Outgoing {
  id: string;
  to: string;
  toName: string;
  status: OutgoingStatus;
  error: string;
  until: number;
}
// What happened to a request (asked of this device, or made by it), newest first: shown on the Requests tab.
export interface HistoryItem {
  id: string;
  dir: "in" | "out";
  name: string;
  label: string;
  status: "accepted" | "declined" | "expired" | "cancelled" | "busy";
  at: number;
}
interface Meta {
  remote: { hostName: string; label: string; since: number } | null;
  roster: Roster;
}
export interface RemoteStatus {
  remote: Meta["remote"]; // set while this device is controlling someone else's presenter
  roster: Roster;
  asks: IncomingAsk[]; // requests waiting for this device's answer
  outgoing: Outgoing | null;
  history: HistoryItem[];
  requestsOpen: boolean; // the Requests tab is on screen (so the floating prompt would only repeat it)
  notice: string; // why a connection ended
  epoch: number; // goes up whenever this device moves between its own presenter and someone else's
}

const EMPTY_ROSTER: Roster = { allow: true, hosts: [], remotes: [] };
let status: RemoteStatus = { remote: null, roster: EMPTY_ROSTER, asks: [], outgoing: null, history: [], requestsOpen: false, notice: "", epoch: 0 };
const listeners = new Set<() => void>();
const set = (p: Partial<RemoteStatus>) => {
  status = { ...status, ...p };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

const remember = (h: Omit<HistoryItem, "at">) => set({ history: [{ ...h, at: Date.now() }, ...status.history.filter((x) => x.id !== h.id)].slice(0, 20) });

// "Chrome on Mac", "Safari on iPhone": what the other person sees to tell devices apart.
export function deviceLabel(): string {
  if (typeof navigator === "undefined") return "A device";
  const ua = navigator.userAgent;
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /CrOS/.test(ua) ? "Chromebook" : /Linux/.test(ua) ? "Linux" : "";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /CriOS|Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  return os ? `${browser} on ${os}` : browser;
}

const REASONS: Record<string, string> = {
  removed: "The host disconnected this device.",
  expired: "The remote connection ended: the host has been away for a while.",
};

// The answer to "who am I connected to" that every join from a controller carries.
let leftOnPurpose = false;
export function applyRemoteMeta(meta: Meta | undefined | null) {
  if (!meta) return;
  const was = Boolean(status.remote);
  const now = Boolean(meta.remote);
  const quiet = leftOnPurpose;
  if (was && !now) leftOnPurpose = false;
  set({
    remote: meta.remote,
    roster: meta.roster,
    ...(was !== now ? { outgoing: null } : {}), // connecting or leaving settles any request that was open
    ...(was !== now || status.remote?.since !== meta.remote?.since ? { epoch: status.epoch + 1 } : {}),
    // Connected from before (a reload) and no longer is, e.g. the server restarted
    ...(was && !now && !status.notice && !quiet ? { notice: "The remote connection ended." } : {}),
  });
}

// A short chime so a host looking at the projector notices the request.
function ding() {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(880, ctx.currentTime);
    o.frequency.setValueAtTime(1175, ctx.currentTime + 0.12);
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.4);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.42);
    o.onended = () => void ctx.close();
  } catch {
    // no sound
  }
}

// ---- listening ------------------------------------------------------------------------------------------

let users = 0;
let detach: (() => void) | null = null;

function attach() {
  const socket = getSocket();
  const join = () =>
    socket.emit("present:join", { here: true, label: deviceLabel() }, (_s: unknown, _id: unknown, meta: Meta | undefined) => applyRemoteMeta(meta));
  const onAsk = (a: { id: string; from: IncomingAsk["from"]; seconds: number }) => {
    if (status.asks.some((x) => x.id === a.id)) return;
    set({ asks: [...status.asks, { id: a.id, from: a.from, until: Date.now() + a.seconds * 1000 }] });
    ding();
  };
  // Taken off the list without this device answering: the other side withdrew it (or another tab of this device answered).
  const onAskDone = (a: { id: string }) => {
    const gone = status.asks.find((x) => x.id === a.id);
    if (gone) remember({ id: gone.id, dir: "in", name: gone.from.name, label: gone.from.label, status: "cancelled" });
    set({ asks: status.asks.filter((x) => x.id !== a.id) });
  };
  const onResult = (r: { id: string; status: OutgoingStatus }) => {
    const o = status.outgoing;
    if (o?.id !== r.id) return;
    set({ outgoing: { ...o, status: r.status } });
    if (r.status !== "waiting" && r.status !== "error") remember({ id: `out-${r.id}`, dir: "out", name: o.toName, label: "", status: r.status === "accepted" || r.status === "declined" || r.status === "busy" || r.status === "cancelled" ? r.status : "expired" });
  };
  const onRoster = (r: Roster) => set({ roster: r });
  const onChanged = (c: { state: "joined" | "left"; reason?: string }) => {
    // Moving between presenters: join again, which tells us (and the page) where this device is now.
    if (c.state === "left") {
      leftOnPurpose = c.reason === "left";
      if (!leftOnPurpose) set({ notice: REASONS[c.reason ?? ""] ?? "The remote connection ended." });
    }
    join();
  };
  socket.on("connect", join);
  socket.on("present:remote:ask", onAsk);
  socket.on("present:remote:ask:done", onAskDone);
  socket.on("present:remote:result", onResult);
  socket.on("present:remote:roster", onRoster);
  socket.on("present:remote:changed", onChanged);
  // Requests that nobody answered fall off the list.
  const tick = setInterval(() => {
    const now = Date.now();
    const lapsed = status.asks.filter((a) => a.until < now);
    if (lapsed.length) {
      lapsed.forEach((a) => remember({ id: a.id, dir: "in", name: a.from.name, label: a.from.label, status: "expired" }));
      set({ asks: status.asks.filter((a) => a.until >= now) });
    }
    if (status.outgoing?.status === "waiting" && status.outgoing.until + 3000 < now) set({ outgoing: { ...status.outgoing, status: "expired" } });
  }, 1000);
  if (socket.connected) join();
  else socket.connect();
  return () => {
    clearInterval(tick);
    socket.off("connect", join);
    socket.off("present:remote:ask", onAsk);
    socket.off("present:remote:ask:done", onAskDone);
    socket.off("present:remote:result", onResult);
    socket.off("present:remote:roster", onRoster);
    socket.off("present:remote:changed", onChanged);
    // Present is closed here: this device can no longer be asked for. (A device that is a remote stays connected.)
    if (socket.connected) socket.emit("present:away");
    set({ asks: [] });
  };
}

// Mount while Present is open (the schedules page and the controller): it announces this device so others can find it,
// and hears requests. Returns the current status.
export function useRemote(listen = false): RemoteStatus {
  useEffect(() => {
    if (!listen) return;
    if (users++ === 0) detach = attach();
    return () => {
      if (--users === 0) {
        detach?.();
        detach = null;
      }
    };
  }, [listen]);
  return useSyncExternalStore(subscribe, () => status, () => status);
}

// ---- actions ---------------------------------------------------------------------------------------------

export function fetchDevices(): Promise<{ devices: RemoteDevice[]; current: string; error?: string }> {
  const socket = getSocket();
  if (!socket.connected) return Promise.resolve({ devices: [], current: "", error: "Not connected." });
  return new Promise((res) => {
    const t = setTimeout(() => res({ devices: [], current: "", error: "No answer from the server." }), 5000);
    socket.emit("present:remote:list", (r: { devices: RemoteDevice[]; current: string; error?: string }) => {
      clearTimeout(t);
      res(r);
    });
  });
}

export function requestRemote(device: RemoteDevice) {
  const socket = getSocket();
  const base = { to: device.id, toName: device.name };
  set({ notice: "", outgoing: { id: "", ...base, status: "waiting", error: "", until: Date.now() + 60_000 } });
  socket.emit("present:remote:request", { to: device.id, label: deviceLabel() }, (r: { ok: boolean; id?: string; error?: string; seconds?: number }) => {
    if (!r?.ok) return set({ outgoing: { id: "", ...base, status: "error", error: r?.error || "Couldn’t send the request.", until: 0 } });
    // The answer can beat this acknowledgement; keep a result that already came.
    const current = status.outgoing;
    set({ outgoing: { ...(current ?? { ...base, error: "", status: "waiting" as OutgoingStatus }), id: r.id ?? "", until: Date.now() + (r.seconds ?? 60) * 1000 } });
  });
}
export function cancelRequest() {
  const o = status.outgoing;
  if (o?.id && o.status === "waiting") getSocket().emit("present:remote:cancel", { id: o.id });
  set({ outgoing: null });
}
export const dismissOutgoing = () => set({ outgoing: null });
export const clearHistory = () => set({ history: [] });
export const setRequestsOpen = (on: boolean) => set({ requestsOpen: on });
export const dismissNotice = () => set({ notice: "" });
export function answerAsk(id: string, accept: boolean) {
  const a = status.asks.find((x) => x.id === id);
  if (a) remember({ id, dir: "in", name: a.from.name, label: a.from.label, status: accept ? "accepted" : "declined" });
  getSocket().emit("present:remote:answer", { id, accept });
  set({ asks: status.asks.filter((a) => a.id !== id) });
}
export const setAllowRequests = (on: boolean) => getSocket().emit("present:remote:allow", { on });
export const kickRemote = (id: string) => getSocket().emit("present:remote:kick", { id });
export const leaveRemote = () => getSocket().emit("present:remote:leave");

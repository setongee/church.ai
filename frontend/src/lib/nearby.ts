"use client";

// Remote control with no internet and no server: "Nearby".
//
// Two devices on the same wifi (or one device's hotspot) connect straight to each other over a WebRTC data channel. Because there is no
// server to introduce them, they swap two short codes by hand: the host shows a code (as a QR code and as text), the other device
// reads it and shows a reply code, and the host reads that. Only the host's own screen is touched, and only by a device whose reply
// the host entered - that is the approval.
//
//   host    the device whose screen is driven. It keeps the display state (as it always does) and tells the remote about it.
//   remote  the device that controls. Its controls send patches to the host instead of the server; it shows the host's state.
//
// Messages are small JSON objects (see `Msg`). Anything big (a schedule, a slide with a picture) is split into pieces and put back
// together. Links are watched with a heartbeat, so a device that walks out of range is dropped within seconds.
import { useSyncExternalStore } from "react";
import type { PresentPatch, PresentSession, PresentState, Schedule, Slide } from "./present";
import { deviceLabel } from "./remote";

export interface NearbyLink {
  id: string;
  name: string;
  label: string;
  since: number;
}
export interface NearbyRemote {
  name: string; // the host's
  label: string;
  since: number;
  session: PresentSession | null; // the service the host is running
  schedule: Schedule | null;
}
export interface NearbyStatus {
  supported: boolean;
  offer: { id: string; code: string } | null; // host: a code waiting for the other device's reply
  links: NearbyLink[]; // host: devices controlling this one
  reply: { code: string } | null; // remote: the reply to show the host while the link comes up
  remote: NearbyRemote | null; // remote: set while this device controls a nearby host
  busy: boolean;
  error: string;
}

export type ShowCmd = { action: "start"; slides: Slide[]; seconds: number; loop: boolean; name: string } | { action: "pause" | "resume" | "next" | "prev" | "stop" };
export type Msg =
  | { t: "hello"; name: string; label: string; session?: PresentSession | null }
  | { t: "state"; s: PresentState }
  | { t: "schedule"; s: Schedule }
  | { t: "session"; session: PresentSession | null }
  | { t: "patch"; p: PresentPatch }
  | { t: "show"; cmd: ShowCmd }
  | { t: "video"; action: string }
  | { t: "close" }
  | { t: "ping" }
  | { t: "bye" };

// What the host's controller does with what a remote sends (registered by the Present controller while it is open).
export interface HostHandlers {
  patch: (p: PresentPatch) => void;
  show: (cmd: ShowCmd) => void;
  video: (action: string) => void;
  close: () => void;
}

export const nearbySupported = () => typeof window !== "undefined" && typeof RTCPeerConnection !== "undefined";
const supported = nearbySupported;
let status: NearbyStatus = { supported: false, offer: null, links: [], reply: null, remote: null, busy: false, error: "" };
const listeners = new Set<() => void>();
const set = (p: Partial<NearbyStatus>) => {
  status = { ...status, supported: supported(), ...p };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export function useNearby(): NearbyStatus {
  return useSyncExternalStore(subscribe, () => status, () => status);
}
export const nearbyRemoteActive = () => Boolean(status.remote);

// ---- codes ----------------------------------------------------------------------------------------------

const toB64 = (u: Uint8Array) => {
  let s = "";
  u.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const fromB64 = (t: string) => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

// A code is the connection details, squeezed small enough for a QR code a phone can read. Of everything in a connection description
// only a few things are the devices' own (the one-time username and password, the certificate fingerprint, the addresses): those are
// sent, and the rest, which is the same boilerplate every time, is put back on the other side. (If a browser words its description
// differently from what this expects, the whole description is sent compressed instead.)
const squeeze = (kind: "o" | "a", sdp: string): string | null => {
  const one = (re: RegExp) => re.exec(sdp)?.[1];
  const ufrag = one(/a=ice-ufrag:(\S+)/);
  const pwd = one(/a=ice-pwd:(\S+)/);
  const fp = one(/a=fingerprint:sha-256 ([0-9A-Fa-f:]+)/);
  const hosts = [...sdp.matchAll(/a=candidate:\S+ 1 udp \d+ (\S+) (\d+) typ host/g)].map((m) => `${m[1]}|${m[2]}`);
  if (!ufrag || !pwd || !fp || !hosts.length || !/m=application \d+ UDP\/DTLS\/SCTP webrtc-datachannel/.test(sdp)) return null;
  const bytes = Uint8Array.from(fp.split(":").map((h) => parseInt(h, 16)));
  if (bytes.length !== 32) return null;
  return `FAFC2.${[kind, ufrag, pwd, toB64(bytes), ...hosts].join(",")}`;
};
const expand = (parts: string[]): { k: "o" | "a"; sdp: string } => {
  const [k, ufrag, pwd, fp, ...hosts] = parts;
  if ((k !== "o" && k !== "a") || !ufrag || !pwd || !fp || !hosts.length) throw new Error("bad");
  const fingerprint = [...fromB64(fp)].map((b) => b.toString(16).toUpperCase().padStart(2, "0")).join(":");
  const lines = [
    "v=0",
    "o=- 1 2 IN IP4 127.0.0.1",
    "s=-",
    "t=0 0",
    "a=group:BUNDLE 0",
    "a=extmap-allow-mixed",
    "a=msid-semantic: WMS",
    "m=application 9 UDP/DTLS/SCTP webrtc-datachannel",
    "c=IN IP4 0.0.0.0",
    ...hosts.map((h, i) => {
      const [host, port] = h.split("|");
      return `a=candidate:${i + 1} 1 udp ${2113937151 - i} ${host} ${port} typ host generation 0`;
    }),
    `a=ice-ufrag:${ufrag}`,
    `a=ice-pwd:${pwd}`,
    "a=ice-options:trickle",
    `a=fingerprint:sha-256 ${fingerprint}`,
    `a=setup:${k === "o" ? "actpass" : "active"}`,
    "a=mid:0",
    "a=sctp-port:5000",
    "a=max-message-size:262144",
  ];
  return { k, sdp: `${lines.join("\r\n")}\r\n` };
};

async function pack(kind: "o" | "a", sdp: string): Promise<string> {
  const short = squeeze(kind, sdp);
  if (short) return short;
  const raw = new TextEncoder().encode(JSON.stringify({ k: kind, sdp }));
  if (typeof CompressionStream === "undefined") return `FAFC0.${toB64(raw)}`;
  const out = await new Response(new Blob([raw as BlobPart]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer();
  return `FAFC1.${toB64(new Uint8Array(out))}`;
}
async function unpack(code: string): Promise<{ k: "o" | "a"; sdp: string }> {
  const clean = code.replace(/\s+/g, "");
  try {
    const short = /^FAFC2\.(.+)$/.exec(clean);
    if (short) return expand(short[1].split(","));
    const m = /^FAFC([01])\.([A-Za-z0-9_-]+)$/.exec(clean);
    if (!m) throw new Error("not ours");
    const bytes = fromB64(m[2]);
    const text = m[1] === "1" ? await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text() : new TextDecoder().decode(bytes);
    const o = JSON.parse(text);
    if ((o.k !== "o" && o.k !== "a") || typeof o.sdp !== "string") throw new Error("bad");
    return o;
  } catch {
    throw new Error(/^FAFC/.test(clean) ? "That code is damaged or incomplete. Copy it again, whole." : "That isn’t a pairing code from this app.");
  }
}

// ---- the connection --------------------------------------------------------------------------------------

const RTC: RTCConfiguration = { iceServers: [] }; // no internet needed: the devices find each other on the local network
const CHUNK = 48_000;
const rnd = () => Math.random().toString(36).slice(2, 10);

// The connection's own address details, once they are all known (there is no way to add them later: nobody to tell).
async function localSdp(pc: RTCPeerConnection, kind: "offer" | "answer"): Promise<string> {
  await pc.setLocalDescription(kind === "offer" ? await pc.createOffer() : await pc.createAnswer());
  if (pc.iceGatheringState !== "complete") {
    await new Promise<void>((res) => {
      const done = () => {
        pc.removeEventListener("icegatheringstatechange", on);
        res();
      };
      const on = () => pc.iceGatheringState === "complete" && done();
      pc.addEventListener("icegatheringstatechange", on);
      setTimeout(done, 5000);
    });
  }
  return pc.localDescription?.sdp ?? "";
}

function send(dc: RTCDataChannel | null | undefined, msg: Msg) {
  if (!dc || dc.readyState !== "open") return;
  const text = JSON.stringify(msg);
  if (text.length <= CHUNK) return dc.send(text);
  const id = rnd();
  const n = Math.ceil(text.length / CHUNK);
  for (let i = 0; i < n; i++) dc.send(JSON.stringify({ c: id, i, n, d: text.slice(i * CHUNK, (i + 1) * CHUNK) }));
}
function listen(dc: RTCDataChannel, onMsg: (m: Msg) => void) {
  const parts = new Map<string, string[]>();
  dc.onmessage = (e) => {
    try {
      const m = JSON.parse(String(e.data));
      if (m && m.c) {
        const list = parts.get(m.c) ?? [];
        list[m.i] = m.d;
        parts.set(m.c, list);
        if (list.filter((x) => x !== undefined).length === m.n) {
          parts.delete(m.c);
          onMsg(JSON.parse(list.join("")));
        }
        return;
      }
      onMsg(m);
    } catch {
      // not ours
    }
  };
}

interface Peer {
  pc: RTCPeerConnection;
  dc: RTCDataChannel | null;
  seen: number;
  beat: ReturnType<typeof setInterval> | null;
}
const closePeer = (p: Peer | null) => {
  if (!p) return;
  if (p.beat) clearInterval(p.beat);
  try {
    p.dc?.close();
    p.pc.close();
  } catch {
    // already closed
  }
};
// Heartbeat: both sides ping every few seconds; silence for a while means the other device is gone.
function watch(peer: Peer, gone: () => void) {
  peer.seen = Date.now();
  peer.beat = setInterval(() => {
    if (Date.now() - peer.seen > 12_000) return gone();
    send(peer.dc, { t: "ping" });
  }, 4000);
  peer.pc.onconnectionstatechange = () => (peer.pc.connectionState === "failed" || peer.pc.connectionState === "closed") && gone();
}

// ---- host ---------------------------------------------------------------------------------------------------

let pending: (Peer & { id: string; timer: ReturnType<typeof setTimeout> }) | null = null;
const links = new Map<string, Peer & { name: string; label: string; since: number }>();
let handlers: HostHandlers | null = null;
let scheduleHandler: ((s: Schedule) => void) | null = null;
let hostState: PresentState | null = null;
let hostSchedule: Schedule | null = null;
let hostSession: PresentSession | null = null;
let hostName = "";
let lastSchedule = ""; // what the remotes were last sent (so an unchanged schedule isn't sent again)

const publishLinks = () => set({ links: [...links.entries()].map(([id, l]) => ({ id, name: l.name, label: l.label, since: l.since })) });
const toAll = (msg: Msg) => links.forEach((l) => send(l.dc, msg));

export const setHostHandlers = (h: HostHandlers | null) => {
  handlers = h;
};
// A schedule the remote saved (the host's schedule editor takes it).
export const setHostScheduleHandler = (fn: ((s: Schedule) => void) | null) => {
  scheduleHandler = fn;
};
// The host's controller tells the nearby devices what is on screen, which schedule it has, and which service is running.
export function publishState(s: PresentState) {
  hostState = s;
  if (links.size) toAll({ t: "state", s });
}
export function publishSchedule(s: Schedule | null) {
  hostSchedule = s;
  if (!s || !links.size) return;
  const json = JSON.stringify(s);
  if (json === lastSchedule) return;
  lastSchedule = json;
  toAll({ t: "schedule", s });
}
export function publishSession(session: PresentSession | null) {
  hostSession = session;
  if (links.size) toAll({ t: "session", session });
}

function dropLink(id: string, tell = true) {
  const l = links.get(id);
  if (!l) return;
  if (tell) send(l.dc, { t: "bye" });
  links.delete(id);
  closePeer(l);
  publishLinks();
}

function onHostMessage(peer: Peer, id: string, m: Msg) {
  (links.get(id) ?? peer).seen = Date.now(); // (a connected device is a copy of the pending one: the heartbeat watches the copy)
  if (m.t === "hello") {
    if (!pending || pending.id !== id) return;
    const p = pending;
    clearTimeout(p.timer);
    pending = null;
    links.set(id, { ...p, name: String(m.name || "Presenter").slice(0, 60), label: String(m.label || "A device").slice(0, 60), since: Date.now() });
    watch(links.get(id)!, () => dropLink(id, false));
    set({ offer: null, busy: false, error: "" });
    publishLinks();
    send(p.dc, { t: "hello", name: hostName, label: deviceLabel(), session: hostSession });
    if (hostState) send(p.dc, { t: "state", s: hostState });
    if (hostSchedule) {
      lastSchedule = JSON.stringify(hostSchedule);
      send(p.dc, { t: "schedule", s: hostSchedule });
    }
    return;
  }
  if (!links.has(id)) return; // not connected yet
  if (m.t === "bye") return dropLink(id, false);
  if (m.t === "schedule") return scheduleHandler?.(m.s);
  const h = handlers;
  if (!h) return;
  if (m.t === "patch") h.patch(m.p);
  else if (m.t === "show") h.show(m.cmd);
  else if (m.t === "video") h.video(m.action);
  else if (m.t === "close") h.close();
}

// 1. The host makes a code.
export async function createOffer(identity: { name: string }) {
  if (!supported()) return set({ error: "This browser can’t make a nearby connection." });
  cancelOffer();
  hostName = identity.name;
  set({ busy: true, error: "" });
  try {
    const id = rnd();
    const pc = new RTCPeerConnection(RTC);
    const peer: Peer & { id: string; timer: ReturnType<typeof setTimeout> } = { id, pc, dc: pc.createDataChannel("present"), seen: Date.now(), beat: null, timer: setTimeout(() => cancelOffer("The other device didn’t connect in time. Make a new code."), 120_000) };
    pending = peer;
    listen(peer.dc!, (m) => onHostMessage(peer, id, m));
    const code = await pack("o", await localSdp(pc, "offer"));
    if (pending !== peer) return;
    set({ offer: { id, code }, busy: false });
  } catch (e) {
    cancelOffer();
    set({ error: e instanceof Error ? e.message : "Couldn’t make a code." });
  }
}
// 2. The host enters the other device's reply: that is the approval.
export async function acceptReply(code: string) {
  const p = pending;
  if (!p) return set({ error: "Make a new code first." });
  set({ busy: true, error: "" });
  try {
    const a = await unpack(code);
    if (a.k !== "a") throw new Error("That’s a code to show another device, not a reply. Paste the reply the other device shows.");
    await p.pc.setRemoteDescription({ type: "answer", sdp: a.sdp });
    // the link comes up on its own; `hello` from the other device finishes it
  } catch (e) {
    set({ busy: false, error: e instanceof Error ? e.message : "That reply didn’t work." });
  }
}
export function cancelOffer(error = "") {
  if (pending) {
    clearTimeout(pending.timer);
    closePeer(pending);
    pending = null;
  }
  set({ offer: null, busy: false, error });
}
export function disconnectLink(id: string) {
  if (id === "all") [...links.keys()].forEach((k) => dropLink(k));
  else dropLink(id);
}

// ---- remote ---------------------------------------------------------------------------------------------------

let guest: (Peer & { timer: ReturnType<typeof setTimeout> | null }) | null = null;
const stateListeners = new Set<(s: PresentState) => void>();
const scheduleListeners = new Set<(s: Schedule) => void>();
export const onNearbyState = (cb: (s: PresentState) => void) => {
  stateListeners.add(cb);
  return () => void stateListeners.delete(cb);
};
export const onNearbySchedule = (cb: (s: Schedule) => void) => {
  scheduleListeners.add(cb);
  return () => void scheduleListeners.delete(cb);
};

function onGuestMessage(peer: Peer, m: Msg) {
  peer.seen = Date.now();
  if (m.t === "hello") {
    if (guest?.timer) clearTimeout(guest.timer);
    if (guest) guest.timer = null;
    if (!peer.beat) watch(peer, () => leaveNearby("The connection to the host was lost.")); // the heartbeat starts once the host has accepted
    set({ reply: null, busy: false, error: "", remote: { name: m.name || "Presenter", label: m.label || "A device", since: Date.now(), session: m.session ?? null, schedule: null } });
  } else if (!status.remote) return;
  else if (m.t === "state") stateListeners.forEach((l) => l(m.s));
  else if (m.t === "schedule") {
    set({ remote: { ...status.remote, schedule: m.s } });
    scheduleListeners.forEach((l) => l(m.s));
  } else if (m.t === "session") set({ remote: { ...status.remote, session: m.session } });
  else if (m.t === "bye") leaveNearby("The host disconnected this device.");
}

// 1. The other device reads the host's code and makes a reply.
export async function joinWithOffer(code: string, identity: { name: string }) {
  if (!supported()) return set({ error: "This browser can’t make a nearby connection." });
  leaveNearby();
  set({ busy: true, error: "" });
  try {
    const o = await unpack(code);
    if (o.k !== "o") throw new Error("That’s a reply, not the host’s code. Read the code on the host’s screen.");
    const pc = new RTCPeerConnection(RTC);
    const peer: Peer & { timer: ReturnType<typeof setTimeout> | null } = { pc, dc: null, seen: Date.now(), beat: null, timer: null };
    guest = peer;
    peer.timer = setTimeout(() => leaveNearby("Couldn’t connect. Both devices need to be on the same wifi or hotspot, and the host must enter your reply within two minutes."), 120_000);
    pc.ondatachannel = (e) => {
      peer.dc = e.channel;
      listen(e.channel, (m) => onGuestMessage(peer, m));
      e.channel.onopen = () => send(e.channel, { t: "hello", name: identity.name, label: deviceLabel() });
    };
    pc.onconnectionstatechange = () => pc.connectionState === "failed" && leaveNearby("Couldn’t connect. Both devices need to be on the same wifi or hotspot.");
    await pc.setRemoteDescription({ type: "offer", sdp: o.sdp });
    const reply = await pack("a", await localSdp(pc, "answer"));
    if (guest !== peer) return;
    set({ reply: { code: reply }, busy: false });
  } catch (e) {
    leaveNearby(e instanceof Error ? e.message : "Couldn’t use that code.");
  }
}

// Stop controlling the nearby host (or give up on a link that is still coming up).
export function leaveNearby(error = "") {
  const g = guest;
  guest = null;
  if (g) {
    if (g.timer) clearTimeout(g.timer);
    send(g.dc, { t: "bye" });
    closePeer(g);
  }
  set({ reply: null, remote: null, busy: false, error });
}

// ---- what a remote's controls send ----------------------------------------------------------------------------------

export const dismissNearbyError = () => set({ error: "" });

export function nearbySend(msg: Msg) {
  if (guest) send(guest.dc, msg);
}

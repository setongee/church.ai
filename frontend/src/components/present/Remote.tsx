"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Camera, Check, Copy, Loader2, LogOut, MonitorSmartphone, Radio, Smartphone, UserX, Wifi, X } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { acceptReply, cancelOffer, createOffer, disconnectLink, dismissNearbyError, joinWithOffer, leaveNearby, nearbySupported, useNearby } from "@/lib/nearby";
import { answerAsk, cancelRequest, clearHistory, dismissNotice, setRequestsOpen, dismissOutgoing, fetchDevices, kickRemote, leaveRemote, requestRemote, setAllowRequests, useRemote, type RemoteDevice } from "@/lib/remote";
import { btnGhost, btnPrimary, Modal } from "./ui";

// Code fields: 16px on phones (anything smaller makes iOS zoom in when you tap), compact on a desk.
const codeCls = "w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 font-mono text-base leading-snug text-neutral-900 outline-none transition placeholder:text-neutral-400 focus:border-orange-400 focus:ring-4 focus:ring-orange-500/10 sm:text-xs";
// Tap targets: at least 44px tall on a phone.
const tap = "max-sm:min-h-[44px]!"; // (a plain min-h-* loses to the touch-screen rule in globals.css, hence the !)

const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

// A clock that ticks, for countdowns.
function useNow(every = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(t);
  }, [every]);
  return now;
}

const DeviceIcon = ({ label }: { label: string }) => (/iPhone|Android|iPad/.test(label) ? <Smartphone size={18} /> : <MonitorSmartphone size={18} />);

// ---- the header button and its panel --------------------------------------------------------------------

// `variant="icon"` is the phone bar's version: just the icon, a green dot while connected, a count when someone is asking.
export function RemoteButton({ variant = "chip" }: { variant?: "chip" | "icon" }) {
  const r = useRemote();
  const near = useNearby();
  const [open, setOpen] = useState(false);
  const count = r.roster.remotes.length + near.links.length;
  // The phone menu opens the panel through this (its "Remote control" row).
  useEffect(() => {
    const openIt = () => setOpen(true);
    window.addEventListener("present:remote-open", openIt);
    return () => window.removeEventListener("present:remote-open", openIt);
  }, []);
  // The QR code maker and reader load on demand: fetch them now, while there is a connection, so Nearby works with none.
  useEffect(() => {
    const t = setTimeout(() => {
      void import("qrcode");
      void import("jsqr");
    }, 1500);
    return () => clearTimeout(t);
  }, []);
  const tone = r.remote || near.remote ? "border-orange-300 bg-orange-50 text-orange-700" : count ? "border-green-200 bg-green-50 text-green-700" : "border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50";
  if (variant === "icon") {
    return (
      <>
        <button onClick={() => setOpen(true)} aria-label="Remote control" className={`relative grid h-11 w-11 shrink-0 place-items-center rounded-xl active:bg-neutral-100 ${r.remote || near.remote ? "text-orange-600" : "text-neutral-700"}`}>
          <MonitorSmartphone size={22} />
          {(r.remote || near.remote || count > 0) && r.asks.length === 0 && <span className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full border-2 border-white bg-green-500" />}
          {r.asks.length > 0 && <span className="absolute right-0.5 top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full border-2 border-white bg-orange-600 px-1 text-[11px] font-bold text-[#ffffff]">{r.asks.length}</span>}
        </button>
        {open && <RemotePanel onClose={() => setOpen(false)} />}
      </>
    );
  }
  return (
    <>
      <button onClick={() => setOpen(true)} aria-label="Remote control" title="Control another presenter from this device, or let another device control this one" className={`relative inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition ${tone}`}>
        <MonitorSmartphone size={16} />
        <span className="hidden sm:inline">{r.remote ? `Remote · ${r.remote.hostName}` : near.remote ? `Nearby · ${near.remote.name}` : count ? `Remote · ${count}` : "Remote"}</span>
        {(r.remote || near.remote || count > 0) && <span className="h-2 w-2 rounded-full bg-current" />}
        {r.asks.length > 0 && <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-orange-600 px-1 text-[11px] font-bold text-[#ffffff]">{r.asks.length}</span>}
      </button>
      {open && <RemotePanel onClose={() => setOpen(false)} />}
    </>
  );
}

// The panel: "Online" (through the server, between two accounts), "Nearby" (a direct link on the same wifi, no internet) and "Requests".
type Tab = "online" | "nearby" | "requests";
function RemotePanel({ onClose }: { onClose: () => void }) {
  const r = useRemote();
  const near = useNearby();
  const offline = typeof navigator !== "undefined" && !navigator.onLine;
  const [tab, setTab] = useState<Tab>(() => (r.asks.length ? "requests" : near.remote || near.links.length || near.offer || near.reply || offline ? "nearby" : "online"));
  const shown: Tab = r.remote ? "online" : near.remote ? "nearby" : tab; // already connected one way: that is the page to show
  useEffect(() => {
    setRequestsOpen(shown === "requests");
    return () => setRequestsOpen(false);
  }, [shown]);
  const tabs: [Tab, string][] = [
    ["online", "Online"],
    ["nearby", "Nearby"],
    ["requests", "Requests"],
  ];
  return (
    <Modal title="Remote control" onClose={onClose}>
      {!r.remote && !near.remote && (
        <div role="tablist" className="mb-5 grid grid-cols-3 gap-1 rounded-xl bg-neutral-100 p-1 text-sm font-semibold">
          {tabs.map(([t, label]) => (
            <button key={t} role="tab" aria-selected={shown === t} onClick={() => setTab(t)} className={`relative max-sm:min-h-[44px]! rounded-lg px-2 py-2 transition ${shown === t ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-500 hover:text-neutral-800"}`}>
              {label}
              {t === "requests" && r.asks.length > 0 && <span className="ml-1.5 inline-grid h-5 min-w-5 place-items-center rounded-full bg-orange-600 px-1 text-[11px] font-bold text-[#ffffff]">{r.asks.length}</span>}
            </button>
          ))}
        </div>
      )}
      {shown === "online" ? <OnlineTab onClose={onClose} /> : shown === "nearby" ? <NearbyTab onClose={onClose} /> : <RequestsTab />}
    </Modal>
  );
}

// Requests to control this device (answer them here too), the one this device sent, and what became of recent ones.
function RequestsTab() {
  const r = useRemote();
  const now = useNow();
  const out = r.outgoing;
  const waiting = out?.status === "waiting";
  const verdict: Record<string, string> = { accepted: "Accepted", declined: "Declined", expired: "No answer", cancelled: "Withdrawn", busy: "Not available" };
  const tone: Record<string, string> = { accepted: "bg-green-50 text-green-700", declined: "bg-neutral-100 text-neutral-600", expired: "bg-amber-50 text-amber-700", cancelled: "bg-neutral-100 text-neutral-500", busy: "bg-amber-50 text-amber-700" };
  return (
    <div className="space-y-6">
      <section aria-label="Requests to control this device">
        <h3 className="text-sm font-semibold text-neutral-900">Asking to control this device</h3>
        {r.asks.length === 0 ? (
          <p className="mt-2 rounded-2xl border border-dashed border-neutral-200 p-5 text-center text-sm text-neutral-500">
            Nobody is asking right now.
            <span className="mt-1 block text-xs text-neutral-400">{r.roster.allow ? "Other presenters can see this device, and a request shows up here (and as a prompt on screen)." : "Requests are switched off, so this device is hidden from the list. Switch them on in the Online tab."}</span>
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {r.asks.map((a) => (
              <li key={a.id} className="rounded-2xl border border-orange-200 bg-orange-50/60 p-3.5">
                <div className="flex items-start gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-orange-600">
                    <DeviceIcon label={a.from.label} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-neutral-900">{a.from.name}</p>
                    <p className="text-xs text-neutral-500">
                      {a.from.label} · {Math.max(0, Math.round((a.until - now) / 1000))}s left
                    </p>
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button onClick={() => answerAsk(a.id, true)} className={`${btnPrimary} ${tap}`}>
                    <Check size={16} /> Accept
                  </button>
                  <button onClick={() => answerAsk(a.id, false)} className={`${btnGhost} ${tap}`}>
                    Decline
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {out && (
        <section aria-label="Your request">
          <h3 className="text-sm font-semibold text-neutral-900">Your request</h3>
          <div className="mt-2 flex items-center justify-between gap-3 rounded-2xl border border-neutral-200 bg-neutral-50 p-3.5 text-sm text-neutral-700">
            <span className="flex items-center gap-2 font-medium">
              {waiting ? <Loader2 size={15} className="animate-spin" /> : out.status === "accepted" ? <Check size={15} /> : <X size={15} />}
              {waiting ? `Waiting for ${out.toName}… ${mmss(Math.max(0, Math.round((out.until - now) / 1000)))}` : out.status === "error" ? out.error || "Couldn’t send the request" : `${out.toName}: ${verdict[out.status] ?? out.status}`}
            </span>
            <button onClick={waiting ? cancelRequest : dismissOutgoing} className="shrink-0 text-xs font-semibold underline">
              {waiting ? "Cancel" : "OK"}
            </button>
          </div>
        </section>
      )}

      <section aria-label="Recent requests" className="border-t border-neutral-100 pt-5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-neutral-900">Recent</h3>
          {r.history.length > 0 && (
            <button onClick={clearHistory} className="text-xs font-semibold text-neutral-500 underline">
              Clear
            </button>
          )}
        </div>
        {r.history.length === 0 ? (
          <p className="mt-2 text-sm text-neutral-400">Requests you answer or send show up here.</p>
        ) : (
          <ul className="mt-2 divide-y divide-neutral-100">
            {r.history.map((h) => (
              <li key={h.id} className="flex items-center gap-3 py-2.5">
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${tone[h.status] ?? tone.cancelled}`}>{verdict[h.status] ?? h.status}</span>
                <span className="min-w-0 flex-1 truncate text-sm text-neutral-700">
                  {h.dir === "in" ? `${h.name} asked to control this device` : `You asked ${h.name}`}
                  {h.label ? <span className="text-neutral-400"> · {h.label}</span> : null}
                </span>
                <span className="shrink-0 text-xs text-neutral-400">{clock(h.at)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function OnlineTab({ onClose }: { onClose: () => void }) {
  const r = useRemote();
  const now = useNow();
  const [devices, setDevices] = useState<RemoteDevice[] | null>(null);
  const [error, setError] = useState("");

  // The list of presenters that could be controlled, kept fresh while this is open.
  useEffect(() => {
    if (r.remote) return;
    let alive = true;
    const load = async () => {
      const res = await fetchDevices();
      if (!alive) return;
      setDevices(res.devices);
      setError(res.error ?? "");
    };
    void load();
    const t = setInterval(load, 4000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [r.remote]);

  const out = r.outgoing;
  const waiting = out?.status === "waiting";

  return (
    <>
      <div className="space-y-6">
        {r.notice && (
          <p className="flex items-start justify-between gap-3 rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800">
            {r.notice}
            <button onClick={dismissNotice} aria-label="Dismiss" className="shrink-0 text-amber-600 hover:text-amber-800">
              <X size={15} />
            </button>
          </p>
        )}

        {r.remote ? (
          // ---- this device is a remote
          <section className="space-y-3">
            <div className="rounded-2xl border border-orange-200 bg-orange-50 p-4">
              <p className="text-sm font-semibold text-orange-800">You’re controlling {r.remote.hostName}’s presenter</p>
              <p className="mt-0.5 text-xs text-orange-700/80">
                {r.remote.label} · since {clock(r.remote.since)}. Everything you do in Present now happens on their screen, and you see what they see. They can keep working at the same time.
              </p>
              <button
                onClick={() => {
                  leaveRemote();
                  onClose();
                }}
                className={`${btnGhost} mt-3`}
              >
                <LogOut size={15} /> Leave remote
              </button>
            </div>
            <Roster />
          </section>
        ) : (
          <>
            {/* ---- control another device */}
            <section>
              <h3 className="text-sm font-semibold text-neutral-900">Control another device</h3>
              <p className="mt-0.5 text-xs text-neutral-500">Presenters who have Present open right now. They’re asked first, and can say no.</p>

              {out && (
                <div className={`mt-3 rounded-2xl border p-3.5 text-sm ${out.status === "accepted" ? "border-green-200 bg-green-50 text-green-800" : waiting ? "border-orange-200 bg-orange-50 text-orange-800" : "border-neutral-200 bg-neutral-50 text-neutral-700"}`}>
                  <div className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2 font-medium">
                      {waiting ? <Loader2 size={15} className="animate-spin" /> : out.status === "accepted" ? <Check size={15} /> : <X size={15} />}
                      {waiting
                        ? `Waiting for ${out.toName} to accept… ${mmss(Math.max(0, Math.round((out.until - now) / 1000)))}`
                        : out.status === "accepted"
                          ? `Connected to ${out.toName}`
                          : out.status === "declined"
                            ? `${out.toName} declined`
                            : out.status === "expired"
                              ? `${out.toName} didn’t answer`
                              : out.status === "busy"
                                ? "That connection isn’t available right now"
                                : out.status === "cancelled"
                                  ? "Request cancelled"
                                  : out.error || "Couldn’t send the request"}
                    </span>
                    {waiting ? (
                      <button onClick={cancelRequest} className="text-xs font-semibold underline">
                        Cancel
                      </button>
                    ) : (
                      <button onClick={dismissOutgoing} className="text-xs font-semibold underline">
                        OK
                      </button>
                    )}
                  </div>
                </div>
              )}

              <ul className="mt-3 space-y-2">
                {devices === null && (
                  <li className="flex items-center gap-2 py-3 text-sm text-neutral-400">
                    <Loader2 size={15} className="animate-spin" /> Looking for devices…
                  </li>
                )}
                {devices?.map((d) => (
                  <li key={d.id} className="flex items-center gap-3 rounded-2xl border border-neutral-100 bg-white p-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-neutral-100 text-neutral-600">
                      <DeviceIcon label={d.label} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-neutral-900">{d.name}</p>
                      <p className="truncate text-xs text-neutral-500">
                        {d.label}
                        {d.schedule ? ` · ${d.schedule}` : " · no service started"}
                      </p>
                      <p className="mt-0.5 flex flex-wrap gap-1.5 text-[11px] font-semibold">
                        {d.live && <span className="rounded-full bg-red-50 px-2 py-0.5 text-red-600">On screen</span>}
                        {d.outputs > 0 && <span className="rounded-full bg-green-50 px-2 py-0.5 text-green-700">Output open</span>}
                        {d.remotes > 0 && <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-neutral-500">{d.remotes} remote{d.remotes > 1 ? "s" : ""} connected</span>}
                      </p>
                    </div>
                    <button onClick={() => requestRemote(d)} disabled={waiting} className={`${btnPrimary} ${tap} shrink-0`}>
                      Request
                    </button>
                  </li>
                ))}
                {devices?.length === 0 && (
                  <li className="rounded-2xl border border-dashed border-neutral-200 p-5 text-center text-sm text-neutral-500">
                    {error || "No other presenter has Present open right now."}
                    <span className="mt-1 block text-xs text-neutral-400">Remote works between two presenter accounts: one account is signed in on one device at a time. Sign the other device in as another presenter and open Present on both.</span>
                  </li>
                )}
              </ul>
            </section>

            {/* ---- let others control this device */}
            <section className="border-t border-neutral-100 pt-5">
              <h3 className="text-sm font-semibold text-neutral-900">Let others control this device</h3>
              <label className="mt-2 flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-neutral-100 p-3.5">
                <span>
                  <span className="block text-sm font-medium text-neutral-800">Allow remote requests</span>
                  <span className="block text-xs text-neutral-500">{r.roster.allow ? "Other presenters can see this device and ask to control it. You decide every time." : "This device is hidden from the list. Nobody can ask."}</span>
                </span>
                <input type="checkbox" checked={r.roster.allow} onChange={(e) => setAllowRequests(e.target.checked)} className="h-5 w-5 accent-orange-600" />
              </label>
              {r.roster.remotes.length > 0 && (
                <div className="mt-3 space-y-2">
                  {r.roster.remotes.map((x) => (
                    <div key={x.id} className="flex items-center gap-3 rounded-2xl bg-green-50 p-3">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white text-green-700">
                        <DeviceIcon label={x.label} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-green-900">{x.name}</p>
                        <p className="truncate text-xs text-green-800/70">
                          {x.label} · since {clock(x.since)}
                        </p>
                      </div>
                      <button onClick={() => kickRemote(x.id)} className="inline-flex max-sm:min-h-[44px]! items-center gap-1.5 rounded-lg border border-green-200 bg-white px-3 py-1.5 text-xs font-semibold text-green-800 hover:bg-green-100 sm:px-2.5">
                        <UserX size={13} /> Disconnect
                      </button>
                    </div>
                  ))}
                  {r.roster.remotes.length > 1 && (
                    <button onClick={() => kickRemote("all")} className="text-xs font-semibold text-red-600 underline">
                      Disconnect everyone
                    </button>
                  )}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </>
  );
}

// Who is connected to this presenter right now.
function Roster() {
  const r = useRemote();
  const people = [...r.roster.hosts.map((h) => ({ ...h, role: "Host" })), ...r.roster.remotes.map((x) => ({ name: x.name, label: x.label, role: "Remote" }))];
  if (!people.length) return null;
  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-widest text-neutral-400">Connected now</p>
      <ul className="mt-2 space-y-1.5">
        {people.map((p, i) => (
          <li key={i} className="flex items-center gap-2 text-sm text-neutral-700">
            <Radio size={13} className="text-green-500" />
            <span className="font-medium">{p.name}</span>
            <span className="text-neutral-400">
              {p.role} · {p.label}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---- the host's prompt -----------------------------------------------------------------------------------

// A request to control this device: shown wherever the host is in Present, and it can't be missed.
export function RemoteAsk() {
  const r = useRemote();
  const now = useNow();
  if (!r.asks.length || r.requestsOpen) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] z-[80] flex flex-col items-center gap-2 px-3">
      {r.asks.map((a) => (
        <div key={a.id} role="alertdialog" aria-label="Remote control request" className="ask-anim pointer-events-auto w-full max-w-md rounded-2xl border border-orange-200 bg-white p-4 shadow-2xl">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-orange-50 text-orange-600">
              <DeviceIcon label={a.from.label} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-neutral-900">{a.from.name} wants to control this presenter</p>
              <p className="mt-0.5 text-xs text-neutral-500">
                From {a.from.label}. If you accept they can change what’s on screen, edit the schedule and end the service, and you can both keep working. You can disconnect them any time.
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button onClick={() => answerAsk(a.id, true)} className={`${btnPrimary} min-h-[48px]!`}>
                  <Check size={16} /> Accept <span className="text-xs font-normal tabular-nums opacity-80">{Math.max(0, Math.round((a.until - now) / 1000))}s</span>
                </button>
                <button onClick={() => answerAsk(a.id, false)} className={`${btnGhost} min-h-[48px]!`}>
                  Decline
                </button>
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ---- the status bar --------------------------------------------------------------------------------------

// Under the header: who this device is controlling, or who is controlling it, and why a connection ended.
export function RemoteBar() {
  const r = useRemote();
  const near = useNearby();
  const [open, setOpen] = useState(false);
  const count = r.roster.remotes.length;
  const pairing = Boolean(near.offer || near.reply);
  const nearError = !near.remote && !pairing ? near.error : "";
  if (!r.remote && !near.remote && !count && !near.links.length && !r.notice && !nearError) return null;
  return (
    <>
      {r.remote ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-orange-200 bg-orange-50 px-3.5 py-2 text-sm text-orange-800">
          <span className="flex items-center gap-2">
            <MonitorSmartphone size={16} />
            <span>
              <b>Remote:</b> you’re controlling {r.remote.hostName}’s presenter. What you do here appears on their screen.
            </span>
          </span>
          <span className="flex items-center gap-2">
            <button onClick={() => setOpen(true)} className="text-xs font-semibold underline">
              Details
            </button>
            <button onClick={leaveRemote} className="inline-flex max-sm:min-h-[44px]! items-center gap-1.5 rounded-lg bg-orange-600 px-3.5 py-1.5 text-xs font-semibold text-[#ffffff] hover:bg-orange-700">
              <LogOut size={13} /> Leave remote
            </button>
          </span>
        </div>
      ) : near.remote ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-orange-200 bg-orange-50 px-3.5 py-2 text-sm text-orange-800">
          <span className="flex items-center gap-2">
            <Wifi size={16} />
            <span>
              <b>Nearby:</b> you’re controlling {near.remote.name}’s presenter over a direct link, no internet needed.
            </span>
          </span>
          <button onClick={() => leaveNearby()} className="inline-flex max-sm:min-h-[44px]! items-center gap-1.5 rounded-lg bg-orange-600 px-3.5 py-1.5 text-xs font-semibold text-[#ffffff] hover:bg-orange-700">
            <LogOut size={13} /> Leave
          </button>
        </div>
      ) : null}
      {!r.remote && !near.remote && (count > 0 || near.links.length > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-green-200 bg-green-50 px-3.5 py-2 text-sm text-green-800">
          <span className="flex items-center gap-2">
            <Radio size={15} />
            <span>
              <b>{[...r.roster.remotes.map((x) => x.name), ...near.links.map((x) => `${x.name} (nearby)`)].join(", ")}</b> {count + near.links.length > 1 ? "are" : "is"} controlling this presenter as a remote. You can both keep working.
            </span>
          </span>
          <button onClick={() => setOpen(true)} className="text-xs font-semibold underline">
            Manage
          </button>
        </div>
      )}
      {(r.notice || nearError) && (
        <p className="flex items-center justify-between gap-3 rounded-xl bg-amber-50 px-3.5 py-2 text-sm text-amber-800">
          {r.notice || nearError}
          <button
            onClick={() => {
              dismissNotice();
              dismissNearbyError();
            }}
            aria-label="Dismiss"
            className="text-amber-600 hover:text-amber-800"
          >
            <X size={15} />
          </button>
        </p>
      )}
      {open && <RemotePanel onClose={() => setOpen(false)} />}
    </>
  );
}

// ---- Nearby: no internet, a direct link on the same wifi ---------------------------------------------------

function QrCode({ text }: { text: string }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    let alive = true;
    void import("qrcode")
      .then((Q) => Q.toDataURL(text, { errorCorrectionLevel: "L", margin: 2, width: 420 }))
      .then((u) => alive && setSrc(u))
      .catch(() => alive && setSrc(""));
    return () => {
      alive = false;
    };
  }, [text]);
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- a data address made on this device
    <img src={src} alt="Pairing code" className="mx-auto h-60 w-60 rounded-xl border border-neutral-200 bg-white sm:h-72 sm:w-72" />
  ) : (
    <div className="mx-auto grid h-60 w-60 place-items-center sm:h-72 sm:w-72">
      <Loader2 className="animate-spin text-neutral-300" />
    </div>
  );
}

// The same code as text, for when the camera isn't an option (copy it across, or type it).
function CodeBox({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-3">
      <textarea readOnly value={code} rows={2} onFocus={(e) => e.currentTarget.select()} className={codeCls} />
      <button
        onClick={() => {
          void navigator.clipboard?.writeText(code).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          });
        }}
        className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-600 hover:text-neutral-900"
      >
        {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "Copied" : "Copy the code"}
      </button>
    </div>
  );
}

// Reads a QR code with the camera (jsQR, loaded only when this opens).
function QrScanner({ onCode, onCancel }: { onCode: (text: string) => void; onCancel: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState("");
  const done = useRef(onCode);
  useEffect(() => {
    done.current = onCode;
  });
  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser can’t open the camera here. Use the text code instead.");
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } }, audio: false });
        if (stopped) return stream.getTracks().forEach((t) => t.stop());
        const v = video.current;
        if (!v) return;
        v.srcObject = stream;
        await v.play();
        const { default: jsQR } = await import("jsqr");
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        const tick = () => {
          if (stopped || !ctx) return;
          if (v.videoWidth) {
            const k = Math.min(1, 1280 / v.videoWidth);
            canvas.width = Math.round(v.videoWidth * k);
            canvas.height = Math.round(v.videoHeight * k);
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
            const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const hit = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" });
            if (hit?.data) return done.current(hit.data);
          }
          timer = setTimeout(tick, 120);
        };
        tick();
      } catch (e) {
        setError(e instanceof DOMException && e.name === "NotAllowedError" ? "The camera is blocked. Allow it in the browser, or use the text code instead." : e instanceof Error ? e.message : "Couldn’t open the camera.");
      }
    })();
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  return (
    <div className="mt-3">
      {error ? (
        <p className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800">{error}</p>
      ) : (
        <div className="relative overflow-hidden rounded-2xl bg-black">
          <video ref={video} playsInline muted className="aspect-square w-full object-cover" />
          <div aria-hidden className="pointer-events-none absolute inset-8 rounded-2xl border-2 border-white/70" />
        </div>
      )}
      <button onClick={onCancel} className={`${btnGhost} mt-2 w-full`}>
        Cancel
      </button>
    </div>
  );
}

// A view that replaces the tab's content (pairing, scanning): a way back at the top.
function Step({ title, onBack, children }: { title: string; onBack: () => void; children: React.ReactNode }) {
  return (
    <div>
      <button onClick={onBack} className="-ml-1 inline-flex items-center gap-1.5 rounded-lg px-1 py-1.5 text-sm font-semibold text-neutral-600 hover:text-neutral-900 max-sm:min-h-[44px]!">
        <ArrowLeft size={16} /> Back
      </button>
      <h3 className="mt-1 text-base font-semibold text-neutral-900">{title}</h3>
      {children}
    </div>
  );
}

function NearbyTab({ onClose }: { onClose: () => void }) {
  const n = useNearby();
  const { user } = useAuth();
  const name = user?.name || "Presenter";
  const [offerIn, setOfferIn] = useState("");
  const [replyIn, setReplyIn] = useState("");
  const [scan, setScan] = useState<"offer" | "reply" | null>(null);
  const connectWithOffer = (code: string) => {
    setScan(null);
    setOfferIn("");
    void joinWithOffer(code.trim(), { name });
  };
  const connectWithReply = (code: string) => {
    setScan(null);
    setReplyIn("");
    void acceptReply(code.trim());
  };

  if (!nearbySupported()) return <p className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800">This browser can’t connect devices directly. Try Chrome, Edge or Safari.</p>;

  // ---- connected: this device controls a nearby host
  if (n.remote) {
    return (
      <div className="rounded-2xl border border-orange-200 bg-orange-50 p-4">
        <p className="text-sm font-semibold text-orange-800">You’re controlling {n.remote.name}’s presenter</p>
        <p className="mt-0.5 text-xs text-orange-700/80">
          {n.remote.label} · direct link, no internet needed. Everything you do in Present happens on their screen. If the link drops (wifi, distance), pair again.
        </p>
        <button
          onClick={() => {
            leaveNearby();
            onClose();
          }}
          className={`${btnGhost} ${tap} mt-3`}
        >
          <LogOut size={15} /> Leave
        </button>
      </div>
    );
  }

  // ---- reading a code with the camera (replaces everything)
  if (scan === "offer") {
    return (
      <Step title="Scan the host’s code" onBack={() => setScan(null)}>
        <p className="mt-1 text-xs text-neutral-500">Point the camera at the QR code on the host’s screen.</p>
        <QrScanner onCode={connectWithOffer} onCancel={() => setScan(null)} />
      </Step>
    );
  }
  if (scan === "reply" && n.offer) {
    return (
      <Step title="Scan the reply" onBack={() => setScan(null)}>
        <p className="mt-1 text-xs text-neutral-500">Point the camera at the QR code on the other device’s screen.</p>
        <QrScanner onCode={connectWithReply} onCancel={() => setScan(null)} />
      </Step>
    );
  }

  // ---- this device made a reply and the host is reading it
  if (n.reply) {
    return (
      <Step title="Show this reply to the host" onBack={() => leaveNearby()}>
        <p className="mt-1 text-xs text-neutral-500">The host reads it on their screen, and the two connect.</p>
        <div className="mt-3">
          <QrCode text={n.reply.code} />
          <CodeBox code={n.reply.code} />
        </div>
        <p className="mt-3 flex items-center gap-2 text-sm text-neutral-500">
          <Loader2 size={15} className="animate-spin" /> Waiting for the host…
        </p>
      </Step>
    );
  }

  // ---- this device made a pairing code and waits for the other device's reply
  if (n.offer) {
    return (
      <Step title="Pairing code" onBack={() => cancelOffer()}>
        {n.error && <p className="mt-2 rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800">{n.error}</p>}
        <section aria-label="Pairing code" className="mt-1">
          <p className="text-xs font-semibold text-neutral-700">1. Show this code to the other device</p>
          <div className="mt-2">
            <QrCode text={n.offer.code} />
            <CodeBox code={n.offer.code} />
          </div>
          <p className="mt-4 text-xs font-semibold text-neutral-700">2. Read the reply it shows</p>
          <button onClick={() => setScan("reply")} disabled={n.busy} className={`${btnPrimary} ${tap} mt-2 w-full`}>
            <Camera size={16} /> Scan the reply
          </button>
          <textarea value={replyIn} onChange={(e) => setReplyIn(e.target.value)} rows={2} placeholder="or paste the reply: FAFC2.…" className={`${codeCls} mt-2`} />
          <button onClick={() => connectWithReply(replyIn)} disabled={!replyIn.trim() || n.busy} className={`${btnGhost} ${tap} mt-2 w-full`}>
            {n.busy ? <Loader2 size={15} className="animate-spin" /> : null} Connect
          </button>
          <p className="mt-3 text-center text-xs text-neutral-400">Each code works once and expires in two minutes.</p>
        </section>
      </Step>
    );
  }

  // ---- the start: connect to a host's code, or make one
  return (
    <div className="space-y-5">
      <p className="flex items-start gap-2 rounded-xl bg-blue-50 px-3.5 py-2.5 text-xs text-blue-800">
        <Wifi size={15} className="mt-0.5 shrink-0" />
        <span>Nearby needs no internet. The two devices connect straight to each other on the same wifi, or on one device’s hotspot. The host’s device is only ever controlled by a device whose code the host entered.</span>
      </p>
      {n.error && <p className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800">{n.error}</p>}

      {n.links.length > 0 && (
        <section aria-label="Connected nearby devices">
          <h3 className="text-sm font-semibold text-neutral-900">Controlling this device now</h3>
          <div className="mt-2 space-y-2">
            {n.links.map((l) => (
              <div key={l.id} className="flex items-center gap-3 rounded-2xl bg-green-50 p-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white text-green-700">
                  <DeviceIcon label={l.label} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-green-900">{l.name}</p>
                  <p className="truncate text-xs text-green-800/70">
                    {l.label} · nearby · since {clock(l.since)}
                  </p>
                </div>
                <button onClick={() => disconnectLink(l.id)} className="inline-flex max-sm:min-h-[44px]! items-center gap-1.5 rounded-lg border border-green-200 bg-white px-3 py-1.5 text-xs font-semibold text-green-800 hover:bg-green-100 sm:px-2.5">
                  <UserX size={13} /> Disconnect
                </button>
              </div>
            ))}
            {n.links.length > 1 && (
              <button onClick={() => disconnectLink("all")} className="text-xs font-semibold text-red-600 underline">
                Disconnect everyone
              </button>
            )}
          </div>
        </section>
      )}

      <section aria-label="Control a nearby device">
        <h3 className="text-sm font-semibold text-neutral-900">Control a nearby device</h3>
        <p className="mt-0.5 text-xs text-neutral-500">On the host’s device, open Remote → Nearby → “Make a pairing code”. Then read it here.</p>
        <button onClick={() => setScan("offer")} disabled={n.busy} className={`${btnPrimary} ${tap} mt-3 w-full`}>
          <Camera size={16} /> Scan the host’s code
        </button>
        <p className="mt-3 text-center text-[11px] font-semibold uppercase tracking-widest text-neutral-300">or paste it</p>
        <textarea value={offerIn} onChange={(e) => setOfferIn(e.target.value)} rows={2} placeholder="FAFC2.…" className={`${codeCls} mt-1.5`} />
        <button onClick={() => connectWithOffer(offerIn)} disabled={!offerIn.trim() || n.busy} className={`${btnGhost} ${tap} mt-2 w-full`}>
          {n.busy ? <Loader2 size={15} className="animate-spin" /> : null} Connect
        </button>

        <div className="my-5 flex items-center gap-3 text-xs font-semibold uppercase tracking-widest text-neutral-300" aria-hidden>
          <span className="h-px flex-1 bg-neutral-200" /> or <span className="h-px flex-1 bg-neutral-200" />
        </div>

        <button onClick={() => void createOffer({ name })} disabled={n.busy} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#171717] px-4 py-2.5 text-sm font-semibold text-[#ffffff] shadow-sm transition hover:bg-[#262626] disabled:cursor-not-allowed disabled:opacity-50 max-sm:min-h-[48px]!">
          {n.busy ? <Loader2 size={15} className="animate-spin" /> : <Wifi size={16} />} Make a pairing code
        </button>
        <p className="mt-2 text-center text-xs text-neutral-400">Make a code for another device to read, so it can control this one.</p>
      </section>
    </div>
  );
}

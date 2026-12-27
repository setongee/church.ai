"use client";

// Present on a phone. The desktop controller has a busy header, twelve tabs and a column of monitors; on a small screen those become:
//   a slim bar (menu, service name, search, remote), a menu that slides in from the left (everything the header held),
//   a "Library" sheet to switch sections, and (in page.tsx) the pinned Go live strip with a Screen sheet behind it.
import { useRouter } from "next/navigation";
import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { Calendar, Check, ChevronRight, Copy, Layers, Loader2, Menu, Mic, Moon, MonitorSmartphone, Pencil, Plus, Power, PowerOff, RefreshCw, Search, Square, Sun, Trash2, ArrowLeft, HardDriveDownload } from "lucide-react";
import type { Schedule, ScheduleSummary, Wrapper } from "@/lib/present";
import { start as startListening, stop as stopListening, useListen } from "@/lib/listen/store";
import { syncAll, useOfflineStatus } from "@/lib/offline/offline";
import { useRemote } from "@/lib/remote";
import { btnGhost, btnPrimary, inputCls, Modal } from "./ui";
import { RemoteButton } from "./Remote";

const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

// ---- the slim bar ---------------------------------------------------------------------------------------

export function PhoneBar({ title, connected, onMenu, onSearch }: { title: string; connected: boolean; onMenu: () => void; onSearch: () => void }) {
  return (
    <div data-phone-bleed className="flex shrink-0 items-center gap-1 border-b border-neutral-200 bg-white px-2 pt-[env(safe-area-inset-top)]" style={{ minHeight: 56 }}>
      <button onClick={onMenu} aria-label="Menu" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-neutral-700 active:bg-neutral-100">
        <Menu size={24} />
      </button>
      <button onClick={onMenu} className="min-w-0 flex-1 px-1 text-left">
        <span className="block text-[11px] font-bold uppercase tracking-wider text-neutral-500">Present</span>
        <span className="flex items-center gap-2 text-[15px] font-semibold text-neutral-900">
          <span title={connected ? "An output screen is open" : "No output screen is open"} className={`h-2 w-2 shrink-0 rounded-full ${connected ? "bg-green-500" : "bg-neutral-300"}`} />
          <span className="truncate">{title}</span>
        </span>
      </button>
      <button onClick={onSearch} aria-label="Search" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-neutral-700 active:bg-neutral-100">
        <Search size={22} />
      </button>
      <RemoteButton variant="icon" />
    </div>
  );
}

// ---- the menu --------------------------------------------------------------------------------------------

function Item({ icon: Icon, label, hint, tone, onClick }: { icon: ComponentType<{ size?: number }>; label: string; hint?: string; tone?: "danger" | "go"; onClick: () => void }) {
  const color = tone === "danger" ? "text-red-600" : tone === "go" ? "text-green-700" : "text-neutral-800";
  return (
    <button onClick={onClick} className={`flex min-h-[52px] w-full items-center gap-4 rounded-xl px-3 text-left text-[15px] font-semibold active:bg-neutral-100 ${color}`}>
      <span className={tone ? "" : "text-neutral-500"}>
        <Icon size={20} />
      </span>
      <span className="flex-1">{label}</span>
      {hint && <span className="max-w-[9rem] truncate text-xs font-medium text-neutral-400">{hint}</span>}
    </button>
  );
}
const Group = ({ children }: { children: ReactNode }) => <p className="px-3 pb-1 pt-4 text-[11px] font-bold uppercase tracking-widest text-neutral-400">{children}</p>;

export interface PhoneMenuProps {
  open: boolean;
  onClose: () => void;
  serviceName: string;
  outputOnline: boolean;
  connected: boolean;
  onToggleOutput: () => void;
  onEnd: () => void;
  nearbyRemote: boolean;
  kiosk: boolean;
  offlineMode: boolean;
  onRefresh: () => void;
  list: ScheduleSummary[];
  active: Schedule | null;
  onSwitchSchedule: (id: string) => void;
  onCreateSchedule: (name: string) => void;
  onRenameSchedule: (name: string) => void;
  onDuplicateSchedule: () => void;
  onDeleteSchedule: () => void;
  wrappers: Wrapper[];
  activeWrapperId: string;
  onPickWrapper: (w: Wrapper | null) => void;
  onManageWrappers: () => void;
}

export function PhoneMenu(p: PhoneMenuProps) {
  const router = useRouter();
  const listen = useListen();
  const net = useOfflineStatus();
  const remote = useRemote();
  const [sheet, setSheet] = useState<"" | "schedule" | "wrapper">("");
  const [, repaint] = useState(0);
  const dark = typeof document !== "undefined" && document.documentElement.classList.contains("dark");
  useEffect(() => {
    if (!p.open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && p.onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [p]);

  const listening = listen.status !== "off" && listen.status !== "error";
  const pick = (fn: () => void) => () => {
    p.onClose();
    fn();
  };
  const activeWrapper = p.wrappers.find((w) => w._id === p.activeWrapperId);

  return (
    <>
      <div className={`fixed inset-0 z-[55] transition ${p.open ? "pointer-events-auto" : "pointer-events-none"}`} aria-hidden={!p.open}>
        <div onClick={p.onClose} className={`absolute inset-0 bg-black/40 transition-opacity ${p.open ? "opacity-100" : "opacity-0"}`} />
        <aside role="dialog" aria-label="Present menu" className={`absolute inset-y-0 left-0 flex w-[84%] max-w-[340px] flex-col rounded-r-3xl bg-white pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] shadow-2xl transition-transform duration-300 ease-out ${p.open ? "translate-x-0" : "-translate-x-full"}`}>
          <div className="border-b border-neutral-200 px-5 pb-3 pt-4">
            <p className="text-[11px] font-bold uppercase tracking-widest text-neutral-400">Present</p>
            <p className="mt-0.5 truncate text-lg font-semibold text-neutral-900">{p.serviceName || "Service"}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${p.connected ? "bg-green-50 text-green-700" : "bg-neutral-100 text-neutral-500"}`}>{p.connected ? "● Output connected" : "No output open"}</span>
              {net.syncedAt > 0 && <span className="rounded-full bg-neutral-100 px-2.5 py-1 text-[11px] font-bold text-neutral-500">Offline copy · {ago(net.syncedAt)}</span>}
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
            <Group>Service</Group>
            <Item icon={Calendar} label="Schedule" hint={p.active?.name} onClick={() => setSheet("schedule")} />
            {p.wrappers.length > 0 && <Item icon={Layers} label="Wrapper" hint={activeWrapper?.name ?? "None"} onClick={() => setSheet("wrapper")} />}

            <Group>Screen</Group>
            <Item icon={p.outputOnline ? PowerOff : Power} tone={p.outputOnline ? undefined : "go"} label={p.outputOnline ? "Go offline" : "Go online"} hint={p.outputOnline ? "Closes the output window" : undefined} onClick={pick(p.onToggleOutput)} />
            <Item icon={Mic} label="Listen for scriptures" hint={listening ? "On" : "Off"} onClick={() => void (listening ? stopListening() : startListening())} />

            <Group>Connect</Group>
            <Item icon={MonitorSmartphone} label="Remote control" hint={remote.asks.length ? `${remote.asks.length} request${remote.asks.length > 1 ? "s" : ""}` : undefined} onClick={pick(() => window.dispatchEvent(new Event("present:remote-open")))} />
            <Item icon={net.syncing ? Loader2 : HardDriveDownload} label="Save to this device" hint={net.syncing ? "Saving…" : net.syncedAt ? `Updated ${ago(net.syncedAt)}` : "Not saved yet"} onClick={() => !net.syncing && !net.offline && void syncAll()} />

            <div className="mx-2 my-3 h-px bg-neutral-200" />
            {!p.kiosk && !p.offlineMode && <Item icon={ArrowLeft} label="Back to dashboard" onClick={pick(() => router.push("/"))} />}
            {p.kiosk && <Item icon={RefreshCw} label="Refresh" onClick={pick(p.onRefresh)} />}
            <Item
              icon={dark ? Sun : Moon}
              label={dark ? "Light mode" : "Dark mode"}
              onClick={() => {
                const next = !dark;
                document.documentElement.classList.toggle("dark", next);
                repaint((n) => n + 1);
                try {
                  localStorage.setItem("theme", next ? "dark" : "light");
                } catch {}
              }}
            />
            <div className="mx-2 my-3 h-px bg-neutral-200" />
            <Item icon={Square} tone="danger" label={p.nearbyRemote ? "Leave" : "End service"} onClick={pick(p.onEnd)} />
          </div>
        </aside>
      </div>
      {sheet === "schedule" && <ScheduleSheet {...p} onClose={() => setSheet("")} onDone={() => (setSheet(""), p.onClose())} />}
      {sheet === "wrapper" && (
        <Modal title="Wrapper" onClose={() => setSheet("")}>
          <div className="space-y-2">
            {[null, ...p.wrappers].map((w) => {
              const on = (w?._id ?? "") === p.activeWrapperId;
              return (
                <button
                  key={w?._id ?? "none"}
                  onClick={() => {
                    p.onPickWrapper(w);
                    setSheet("");
                    p.onClose();
                  }}
                  className={`flex min-h-[52px] w-full items-center gap-3 rounded-xl border px-4 text-left text-[15px] font-semibold ${on ? "border-orange-500 bg-orange-50 text-orange-700" : "border-neutral-200 text-neutral-800"}`}
                >
                  <span className="flex-1">{w?.name ?? "No wrapper"}</span>
                  {on && <Check size={18} />}
                </button>
              );
            })}
            <button
              onClick={() => {
                setSheet("");
                p.onClose();
                p.onManageWrappers();
              }}
              className={`${btnGhost} mt-2 w-full max-sm:min-h-[48px]!`}
            >
              Manage wrappers
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

function ScheduleSheet(p: PhoneMenuProps & { onDone: () => void }) {
  const [mode, setMode] = useState<"list" | "new" | "rename" | "delete">("list");
  const [text, setText] = useState("");
  const close = p.onDone;
  const back = (
    <button onClick={() => setMode("list")} className="mb-2 inline-flex items-center gap-1.5 text-sm font-semibold text-neutral-600 max-sm:min-h-[44px]!">
      <ArrowLeft size={16} /> Back
    </button>
  );
  if (mode === "new" || mode === "rename") {
    const submit = () => {
      if (!text.trim()) return;
      if (mode === "new") p.onCreateSchedule(text.trim());
      else p.onRenameSchedule(text.trim());
      close();
    };
    return (
      <Modal title={mode === "new" ? "New schedule" : "Rename schedule"} onClose={() => setMode("list")}>
        {back}
        <input autoFocus value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submit()} placeholder="Schedule name" className={`${inputCls} text-base`} />
        <button onClick={submit} disabled={!text.trim()} className={`${btnPrimary} mt-3 w-full max-sm:min-h-[48px]!`}>
          {mode === "new" ? "Create" : "Save"}
        </button>
      </Modal>
    );
  }
  if (mode === "delete") {
    return (
      <Modal title="Delete this schedule?" onClose={() => setMode("list")}>
        {back}
        <p className="text-sm text-neutral-600">“{p.active?.name}” will be deleted. The service running on it ends too.</p>
        <button
          onClick={() => {
            p.onDeleteSchedule();
            close();
          }}
          className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-[#ffffff] max-sm:min-h-[48px]!"
        >
          <Trash2 size={16} /> Delete
        </button>
      </Modal>
    );
  }
  return (
    <Modal title="Schedule" onClose={() => p.onClose()}>
      <div className="space-y-2">
        {p.list.map((s) => {
          const on = s._id === p.active?._id;
          return (
            <button
              key={s._id}
              onClick={() => {
                if (!on) p.onSwitchSchedule(s._id);
                close();
              }}
              className={`flex min-h-[56px] w-full items-center gap-3 rounded-xl border px-4 text-left ${on ? "border-orange-500 bg-orange-50" : "border-neutral-200"}`}
            >
              <span className="min-w-0 flex-1">
                <span className={`block truncate text-[15px] font-semibold ${on ? "text-orange-700" : "text-neutral-800"}`}>{s.name}</span>
                <span className="text-xs text-neutral-400">{s.count} item{s.count === 1 ? "" : "s"}</span>
              </span>
              {on ? <Check size={18} className="text-orange-600" /> : <ChevronRight size={18} className="text-neutral-300" />}
            </button>
          );
        })}
        <button
          onClick={() => {
            setText("");
            setMode("new");
          }}
          className={`${btnPrimary} mt-1 w-full max-sm:min-h-[48px]!`}
        >
          <Plus size={16} /> New schedule
        </button>
        <div className="grid grid-cols-3 gap-2 pt-2">
          <button
            onClick={() => {
              setText(p.active?.name ?? "");
              setMode("rename");
            }}
            className={`${btnGhost} max-sm:min-h-[48px]!`}
          >
            <Pencil size={15} /> Rename
          </button>
          <button
            onClick={() => {
              p.onDuplicateSchedule();
              close();
            }}
            className={`${btnGhost} max-sm:min-h-[48px]!`}
          >
            <Copy size={15} /> Copy
          </button>
          <button onClick={() => setMode("delete")} className={`${btnGhost} text-red-600 max-sm:min-h-[48px]!`}>
            <Trash2 size={15} /> Delete
          </button>
        </div>
      </div>
    </Modal>
  );
}

// ---- the Library: every section, as a grid --------------------------------------------------------------------

export interface LibraryTab {
  id: string;
  label: string;
  icon: ComponentType<{ size?: number }>;
  badge?: string; // a count or a dot
}
export function LibrarySheet({ tabs, current, onPick, onClose }: { tabs: LibraryTab[]; current: string; onPick: (id: string) => void; onClose: () => void }) {
  return (
    <Modal title="Library" onClose={onClose}>
      <div className="grid grid-cols-3 gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => {
              onPick(t.id);
              onClose();
            }}
            className={`relative flex min-h-[88px] flex-col items-center justify-center gap-2 rounded-2xl border px-1 text-[13px] font-semibold ${t.id === current ? "border-orange-500 bg-orange-50 text-orange-700" : "border-neutral-200 text-neutral-700 active:bg-neutral-100"}`}
          >
            <t.icon size={24} />
            <span className="text-center leading-tight">{t.label}</span>
            {t.badge && <span className="absolute right-2 top-2 grid h-5 min-w-5 place-items-center rounded-full bg-orange-600 px-1 text-[11px] font-bold text-[#ffffff]">{t.badge}</span>}
          </button>
        ))}
      </div>
    </Modal>
  );
}

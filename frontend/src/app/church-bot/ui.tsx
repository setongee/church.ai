"use client";

import type { ReactNode } from "react";
import type { BotGroup, BotSettings } from "@/lib/churchBot";

export const card = "rounded-2xl bg-white p-5 sm:p-6";
export const input = "w-full min-w-0 rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-neutral-900 disabled:bg-neutral-50 disabled:text-neutral-400";
export const primary = "inline-flex items-center justify-center gap-2 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-semibold text-[#ffffff] hover:bg-orange-700 disabled:opacity-50";
export const ghost = "inline-flex items-center justify-center gap-2 rounded-xl border border-neutral-200 px-4 py-2.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50";
export const iconBtn = "rounded-lg p-2 text-neutral-400 hover:bg-red-50 hover:text-red-600";
// These answers hold people's personal details (birthdays, numbers), so they are never saved in the browser's cache.
export const noPersist = { persist: false };
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12}:00 ${h < 12 ? "am" : "pm"}`;
export const niceDate = (ymd: string) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const weekdayOf = (ymd: string) => WEEKDAYS[new Date(`${ymd}T12:00:00Z`).getUTCDay()];
export const showNumber = (p: string) => (/^234\d{10}$/.test(p) ? `0${p.slice(3)}` : `+${p}`);

export function Toggle({ on, onChange, label, hint, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  return (
    <label className={`flex items-start justify-between gap-4 ${disabled ? "opacity-50" : "cursor-pointer"}`}>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-neutral-900">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-neutral-500">{hint}</span>}
      </span>
      <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)} className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors ${on ? "bg-orange-600" : "bg-neutral-300"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
      </button>
    </label>
  );
}

export function HourSelect({ value, onChange, max = 23, disabled, label }: { value: number; onChange: (h: number) => void; max?: number; disabled?: boolean; label?: string }) {
  return (
    <select value={value} onChange={(e) => onChange(Number(e.target.value))} disabled={disabled} className={input} aria-label={label}>
      {Array.from({ length: max + 1 }, (_, h) => (
        <option key={h} value={h}>
          {hourLabel(h)}
        </option>
      ))}
    </select>
  );
}

export const ErrorNote = ({ children }: { children?: ReactNode }) => (children ? <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{children}</p> : null);

export const blankGroup = (id: string, name: string): BotGroup => ({
  id,
  name,
  enabled: true,
  style: "",
  about: "",
  reminders: { enabled: false, hour: 18, sameDayHour: 7, dayBefore: true, sameDay: true, image: true, note: "" },
  birthdays: { enabled: false, hour: 8, poster: true },
  pausedUntil: null,
});

// What the settings tabs share: the saved settings, the unsaved edits, and a way to change them.
export interface SettingsCtx {
  shown: BotSettings;
  edit: (patch: Partial<BotSettings>) => void;
  editGroup: (id: string, patch: Partial<BotGroup>) => void;
  connected: boolean;
  // "Also use the name as the WhatsApp profile name" is a choice made when saving.
  syncName: boolean;
  setSyncName: (v: boolean) => void;
}

"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Loader2, MessageSquareText, Pencil, Repeat, Trash2, X } from "lucide-react";
import { addBotEvent, deleteBotEvent, getBotEvents, updateBotEvent, type BotEvent, type BotEventInput, type BotGroup } from "@/lib/churchBot";
import { renderSms, SMS_FIELDS, SMS_PLACEHOLDERS, SUGGESTED, type SmsWording } from "@/lib/smsTemplate";
import { card, ErrorNote, ghost, HourSelect, iconBtn, input, niceDate, noPersist, primary, Toggle, weekdayOf } from "./ui";

const blank: BotEventInput = { title: "", kind: "event", repeat: "none", date: "", endsOn: "", time: "", location: "", description: "", groupIds: [], remindAt: [], sms: { invite: "", dayBefore: "", sameDay: "" } };
const daysLabel = (d: number) => (d === 0 ? "On the day" : d === 1 ? "1 day before" : `${d} days before`);

// The next date (as YYYY-MM-DD, local) that falls on `weekday` (0 = Sunday), today included.
function nextWeekday(weekday: number) {
  const d = new Date();
  d.setDate(d.getDate() + ((weekday - d.getDay() + 7) % 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function EventsTab({ groups }: { groups: BotGroup[] }) {
  const qc = useQueryClient();
  const events = useQuery({ queryKey: ["bot", "events"], queryFn: getBotEvents, meta: noPersist });
  const [f, setF] = useState<BotEventInput>(blank);
  const [editing, setEditing] = useState<string | null>(null);
  const set = (p: Partial<BotEventInput>) => setF((x) => ({ ...x, ...p }));
  const done = () => {
    setF(blank);
    setEditing(null);
    void qc.invalidateQueries({ queryKey: ["bot", "events"] });
  };
  const save = useMutation({ mutationFn: () => (editing ? updateBotEvent(editing, f) : addBotEvent(f)), onSuccess: done });
  const del = useMutation({ mutationFn: deleteBotEvent, onSuccess: () => qc.invalidateQueries({ queryKey: ["bot", "events"] }) });
  const edit = (e: BotEvent) => {
    setEditing(e.id);
    setF({ title: e.title, kind: e.kind, repeat: e.repeat, date: e.date, endsOn: e.endsOn, time: e.time, location: e.location, description: e.description, groupIds: e.groupIds, remindAt: e.remindAt, sms: e.sms ?? blank.sms });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const preset = (title: string, weekday: number, time: string) => setF({ ...blank, title, kind: "service", repeat: "weekly", date: nextWeekday(weekday), time });
  const custom = f.remindAt.length > 0;
  const [smsOpen, setSmsOpen] = useState(false);
  const [smsField, setSmsField] = useState<keyof SmsWording>("invite");
  const setSms = (k: keyof SmsWording, v: string) => set({ sms: { ...f.sms, [k]: v } });
  const hasSms = Object.values(f.sms).some((v) => v.trim());

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]">
      <section className={card}>
        <h2 className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
          <CalendarDays size={16} className="text-orange-600" /> Services &amp; events
        </h2>
        <p className="mt-1 text-xs text-neutral-500">The bot tells people about these, reminds the groups, and takes “I’ll be attending”. A service can repeat every week. Services you create in the app with a date are reminded too.</p>
        <div className="mt-4 space-y-2">
          {events.error ? <p className="text-sm text-red-700">{events.error.message}</p> : !events.data ? <Loader2 size={15} className="animate-spin text-neutral-400" /> : events.data.length === 0 ? <p className="text-sm text-neutral-500">Nothing yet. Add your Sunday and Wednesday services with the buttons on the right.</p> : null}
          {events.data?.map((e) => (
            <div key={e.id} className={`flex items-start gap-3 rounded-xl border p-3 ${editing === e.id ? "border-orange-300 bg-orange-50/40" : "border-neutral-200"}`}>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-neutral-900">
                  <span className="truncate">{e.title}</span>
                  <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-neutral-500">{e.kind}</span>
                  {e.repeat === "weekly" && (
                    <span className="inline-flex items-center gap-1 rounded bg-orange-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-orange-700">
                      <Repeat size={10} /> every {weekdayOf(e.date)}
                    </span>
                  )}
                </p>
                <p className="text-xs text-neutral-500">{[e.nextDay ? `${e.repeat === "weekly" ? "Next: " : ""}${niceDate(e.nextDay)}` : `Ended (${niceDate(e.date)})`, e.time, e.location].filter(Boolean).join(" · ")}</p>
                <p className="mt-0.5 text-xs text-neutral-400">
                  {e.groupIds.length ? `Groups: ${e.groupIds.map((id) => groups.find((g) => g.id === id)?.name || "a group").join(", ")}` : "All groups with reminders on"}
                  {e.remindAt.length ? ` · Reminders: ${e.remindAt.map((r) => `${daysLabel(r.daysBefore).toLowerCase()} at ${r.hour % 12 || 12}${r.hour < 12 ? "am" : "pm"}`).join(", ")}` : ""}
                </p>
                {Object.values(e.sms ?? {}).some((v) => v.trim()) && (
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-neutral-400">
                    <MessageSquareText size={11} /> Own SMS wording
                  </p>
                )}
                {e.attending.length > 0 && (
                  <p className="mt-1 text-xs text-green-700">
                    {e.attending.length} attending: {e.attending.slice(0, 6).join(", ")}
                    {e.attending.length > 6 ? "…" : ""}
                  </p>
                )}
              </div>
              <button onClick={() => edit(e)} aria-label={`Edit ${e.title}`} className="rounded-lg p-2 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-800">
                <Pencil size={15} />
              </button>
              <button onClick={() => window.confirm(`Delete “${e.title}”?${e.repeat === "weekly" ? " It stops repeating." : ""}`) && del.mutate(e.id)} aria-label={`Delete ${e.title}`} className={iconBtn}>
                <Trash2 size={15} />
              </button>
            </div>
          ))}
        </div>
      </section>

      <section className={`${card} h-fit`}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-neutral-900">{editing ? "Edit" : "Add a service or event"}</h2>
          {editing && (
            <button onClick={() => (setEditing(null), setF(blank))} className="inline-flex items-center gap-1 text-xs font-medium text-neutral-500 hover:text-neutral-800">
              <X size={13} /> Cancel
            </button>
          )}
        </div>
        {!editing && (
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => preset("Sunday Service", 0, "9am")} className={ghost}>
              + Sunday service
            </button>
            <button type="button" onClick={() => preset("Midweek Service", 3, "6pm")} className={ghost}>
              + Wednesday service
            </button>
          </div>
        )}
        <form
          onSubmit={(ev) => {
            ev.preventDefault();
            save.mutate();
          }}
          className="mt-4 space-y-3"
        >
          <div className="grid grid-cols-2 gap-2">
            {(["event", "service"] as const).map((k) => (
              <button key={k} type="button" onClick={() => set({ kind: k })} className={`rounded-xl border px-3 py-2 text-sm font-medium ${f.kind === k ? "border-orange-500 bg-orange-50 text-orange-700" : "border-neutral-200 text-neutral-600 hover:bg-neutral-50"}`}>
                {k === "event" ? "Event" : "Service"}
              </button>
            ))}
          </div>
          <input value={f.title} onChange={(e) => set({ title: e.target.value })} className={input} placeholder={f.kind === "service" ? "Service name, e.g. Sunday Service" : "Event name"} maxLength={120} required />
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-neutral-600">{f.repeat === "weekly" ? "First date" : "Date"}</span>
              <input type="date" value={f.date} onChange={(e) => set({ date: e.target.value })} className={input} required />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-neutral-600">Time</span>
              <input value={f.time} onChange={(e) => set({ time: e.target.value })} className={input} placeholder="e.g. 9am" maxLength={60} />
            </label>
          </div>
          <input value={f.location} onChange={(e) => set({ location: e.target.value })} className={input} placeholder="Where" maxLength={160} />
          <textarea value={f.description} onChange={(e) => set({ description: e.target.value })} className={input} rows={2} placeholder="A line or two the bot can tell people" maxLength={1500} />

          <Toggle on={f.repeat === "weekly"} onChange={(v) => set({ repeat: v ? "weekly" : "none" })} label="Repeats every week" hint={f.repeat === "weekly" && f.date ? `Every ${weekdayOf(f.date)}, from ${niceDate(f.date)}.` : "Sunday and midweek services usually do."} />
          {f.repeat === "weekly" && (
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-neutral-600">Stops after (optional)</span>
              <input type="date" value={f.endsOn} onChange={(e) => set({ endsOn: e.target.value })} className={input} />
            </label>
          )}

          <div>
            <span className="mb-1 block text-xs font-medium text-neutral-600">Which groups hear about it</span>
            {groups.length === 0 ? (
              <p className="text-xs text-neutral-500">Add groups on the Groups tab first.</p>
            ) : (
              <div className="space-y-0.5 rounded-xl border border-neutral-200 p-1.5">
                {groups.map((g) => {
                  const on = f.groupIds.includes(g.id);
                  return (
                    <label key={g.id} className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-neutral-50">
                      <input type="checkbox" checked={on} onChange={() => set({ groupIds: on ? f.groupIds.filter((x) => x !== g.id) : [...f.groupIds, g.id] })} className="h-4 w-4 accent-orange-600" />
                      <span className="min-w-0 flex-1 truncate">{g.name || g.id}</span>
                      {!g.reminders.enabled && <span className="text-[10px] text-neutral-400">reminders off</span>}
                    </label>
                  );
                })}
              </div>
            )}
            <p className="mt-1 text-xs text-neutral-400">None ticked = every group that has reminders on.</p>
          </div>

          <div className="space-y-2">
            <Toggle on={custom} onChange={(v) => set({ remindAt: v ? [{ daysBefore: 1, hour: 18 }] : [] })} label="Choose when to remind" hint="Off uses each group’s own day-before and same-day times." />
            {custom && (
              <div className="space-y-2 rounded-xl bg-neutral-50 p-3">
                {f.remindAt.map((r, i) => (
                  <div key={i} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2">
                    <select value={r.daysBefore} onChange={(e) => set({ remindAt: f.remindAt.map((x, j) => (j === i ? { ...x, daysBefore: Number(e.target.value) } : x)) })} className={input} aria-label="How long before">
                      {[0, 1, 2, 3, 4, 5, 6, 7, 10, 14, 21, 30].map((d) => (
                        <option key={d} value={d}>
                          {daysLabel(d)}
                        </option>
                      ))}
                    </select>
                    <HourSelect value={r.hour} onChange={(h) => set({ remindAt: f.remindAt.map((x, j) => (j === i ? { ...x, hour: h } : x)) })} label="At" />
                    <button type="button" onClick={() => set({ remindAt: f.remindAt.filter((_, j) => j !== i) })} aria-label="Remove this reminder" className={iconBtn}>
                      <X size={14} />
                    </button>
                  </div>
                ))}
                {f.remindAt.length < 6 && (
                  <button type="button" onClick={() => set({ remindAt: [...f.remindAt, { daysBefore: 0, hour: 7 }] })} className="text-sm font-semibold text-orange-600 hover:underline">
                    + Another reminder
                  </button>
                )}
                <p className="text-xs text-neutral-400">A reminder on the day itself is not sent after 8pm.</p>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <button type="button" onClick={() => setSmsOpen((o) => !o)} className="flex w-full items-center justify-between gap-2 rounded-xl border border-neutral-200 px-3 py-2 text-left text-sm font-medium text-neutral-700 hover:bg-neutral-50" aria-expanded={smsOpen}>
              <span className="flex items-center gap-2">
                <MessageSquareText size={15} className="text-orange-600" /> SMS wording for invitations
              </span>
              <span className="text-xs font-normal text-neutral-400">{hasSms ? "Custom" : "Standard"}</span>
            </button>
            {smsOpen && (
              <div className="space-y-3 rounded-xl bg-neutral-50 p-3">
                <p className="text-xs text-neutral-500">What people are texted when the bot invites them to this {f.kind}. Leave a box empty to use the standard wording.</p>
                {SMS_FIELDS.map((fld) => (
                  <label key={fld.key} className="block">
                    <span className="mb-1 block text-xs font-medium text-neutral-600">{fld.label}</span>
                    <textarea value={f.sms[fld.key]} onFocus={() => setSmsField(fld.key)} onChange={(e) => setSms(fld.key, e.target.value)} className={input} rows={3} maxLength={320} placeholder="Standard wording" />
                    <span className="mt-0.5 flex justify-between gap-2 text-[11px] text-neutral-400">
                      <span>{fld.hint}</span>
                      <span className="shrink-0">{f.sms[fld.key].length}/320</span>
                    </span>
                    {f.sms[fld.key].trim() && <span className="mt-1 block rounded-lg bg-white px-2.5 py-2 text-xs text-neutral-700 ring-1 ring-neutral-200">{renderSms(f.sms[fld.key], f) || "…"}</span>}
                  </label>
                ))}
                <div>
                  <p className="mb-1 text-xs font-medium text-neutral-600">Add a detail to the box you’re editing</p>
                  <div className="flex flex-wrap gap-1.5">
                    {SMS_PLACEHOLDERS.map((p) => (
                      <button key={p.token} type="button" title={p.means} onClick={() => setSms(smsField, `${f.sms[smsField]}${f.sms[smsField] && !/\s$/.test(f.sms[smsField]) ? " " : ""}${p.token}`.slice(0, 320))} className="rounded-md border border-neutral-200 bg-white px-2 py-1 font-mono text-[11px] text-neutral-700 hover:border-orange-300 hover:text-orange-700">
                        {p.token}
                      </button>
                    ))}
                  </div>
                  <p className="mt-1 text-[11px] text-neutral-400">Hover a detail to see what it fills in. The preview uses the name “Adeola”.</p>
                </div>
                <div className="flex flex-wrap gap-3">
                  <button type="button" onClick={() => set({ sms: { ...SUGGESTED } })} className="text-sm font-semibold text-orange-600 hover:underline">
                    Use suggested wording
                  </button>
                  {hasSms && (
                    <button type="button" onClick={() => set({ sms: { invite: "", dayBefore: "", sameDay: "" } })} className="text-sm font-medium text-neutral-500 hover:text-neutral-800">
                      Back to standard
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          <button type="submit" disabled={save.isPending} className={primary}>
            {save.isPending ? <Loader2 size={15} className="animate-spin" /> : null} {editing ? "Save changes" : f.kind === "service" ? "Add service" : "Add event"}
          </button>
          <ErrorNote>{save.error?.message}</ErrorNote>
        </form>
      </section>
    </div>
  );
}

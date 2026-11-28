"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Cake, CalendarDays, Check, Loader2, MessageCircle, Send, Trash2 } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { addBotEvent, addBotMember, askBot, deleteBotEvent, deleteBotMember, getBotEvents, getBotMembers, getBotSettings, saveBotSettings, type BotAnswer, type BotSettings } from "@/lib/churchBot";
import { whatsappConnect, whatsappGroups, whatsappStatus } from "@/lib/whatsapp";

const card = "rounded-2xl bg-white p-6 sm:p-7";
const input = "w-full min-w-0 rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-neutral-900";
const primary = "inline-flex items-center justify-center gap-2 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-semibold text-[#ffffff] hover:bg-orange-700 disabled:opacity-50";
// These answers hold people's personal details (birthdays), so they are never saved in the browser's cache.
const noPersist = { persist: false };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12}:00 ${h < 12 ? "am" : "pm"}`;
const niceDate = (ymd: string) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function Toggle({ on, onChange, label, hint }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4">
      <span className="min-w-0">
        <span className="block text-sm font-medium text-neutral-900">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-neutral-500">{hint}</span>}
      </span>
      <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors ${on ? "bg-orange-600" : "bg-neutral-300"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
      </button>
    </label>
  );
}

export default function ChurchBotPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const settings = useQuery({ queryKey: ["bot", "settings"], queryFn: getBotSettings, meta: noPersist });
  const events = useQuery({ queryKey: ["bot", "events"], queryFn: getBotEvents, meta: noPersist });
  const members = useQuery({ queryKey: ["bot", "members"], queryFn: getBotMembers, meta: noPersist });
  const wa = useQuery({
    queryKey: ["bot", "wa"],
    queryFn: whatsappStatus,
    meta: noPersist,
    refetchInterval: (q) => (q.state.data && (q.state.data.status === "connecting" || q.state.data.status === "qr") ? 2000 : false),
  });
  const connected = wa.data?.status === "connected";
  const groups = useQuery({ queryKey: ["bot", "groups"], queryFn: whatsappGroups, enabled: connected, meta: noPersist });

  // Edits are kept here until saved; until then the page shows what is saved.
  const [form, setForm] = useState<BotSettings | null>(null);
  const shown = form ?? settings.data ?? null;
  const dirty = form !== null;
  const edit = (patch: Partial<BotSettings>) => shown && setForm({ ...shown, ...patch });
  const save = useMutation({
    mutationFn: (s: BotSettings) => saveBotSettings(s),
    onSuccess: (s) => {
      qc.setQueryData(["bot", "settings"], s);
      setForm(null);
    },
  });
  const link = useMutation({ mutationFn: whatsappConnect, onSuccess: (s) => qc.setQueryData(["bot", "wa"], s) });

  if (!user) return null;
  const groupList = groups.data ?? [];
  // A group that was chosen earlier but isn't in the list (the number left it) still shows, so it can be unticked.
  const chosen = shown?.groups ?? [];
  const known = new Map([...chosen, ...groupList].map((g) => [g.id, g.name]));
  const groupSelect = (value: string, onPick: (id: string) => void) => (
    <select value={value} onChange={(e) => onPick(e.target.value)} className={input}>
      <option value="">Choose a group…</option>
      {[...known].map(([id, name]) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </select>
  );

  return (
    <main className="mx-auto w-full max-w-8xl px-4 py-8 sm:px-6 sm:py-10 lg:px-20">
      <div className="mb-8">
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-neutral-900">
          <Bot size={22} className="text-orange-600" /> Church bot
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-neutral-500">
          An admin assistant on the church’s WhatsApp number. When someone tags it in a group it answers about services and events, makes “I’ll be attending” posters, remembers birthdays, and posts reminders and birthday wishes by itself. It ignores everything it isn’t tagged in.
        </p>
      </div>

      {!shown ? (
        <p className="flex items-center gap-2 text-sm text-neutral-500">
          <Loader2 size={14} className="animate-spin" /> {settings.error ? settings.error.message : "Loading…"}
        </p>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-5">
            <section className={card}>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
                <MessageCircle size={16} className="text-green-600" /> WhatsApp number
              </h2>
              {connected ? (
                <p className="mt-2 text-sm text-neutral-600">Linked as +{wa.data?.number}. The bot answers from this number: people tag it with @ and its name in a group it has been added to.</p>
              ) : wa.data?.status === "qr" && wa.data.qr ? (
                <div className="mt-3 flex flex-wrap items-center gap-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={wa.data.qr} alt="WhatsApp link code" width={200} height={200} className="rounded-lg border border-neutral-200" />
                  <p className="max-w-xs text-sm text-neutral-600">On the phone with the church’s number: WhatsApp → Settings → Linked devices → Link a device, then scan this code.</p>
                </div>
              ) : wa.data?.status === "connecting" ? (
                <p className="mt-3 flex items-center gap-2 text-sm text-neutral-600">
                  <Loader2 size={14} className="animate-spin" /> Connecting…
                </p>
              ) : (
                <div className="mt-2">
                  <p className="text-sm text-neutral-600">{wa.data?.error || "Link the number once; it stays linked."}</p>
                  <button onClick={() => link.mutate()} disabled={link.isPending} className={`${primary} mt-3`}>
                    Link WhatsApp number
                  </button>
                </div>
              )}
              <p className="mt-3 text-xs text-neutral-500">Give this number a clear WhatsApp profile name (for example “FAFC Assistant”) and add it to the groups below: people find it in the @ list by that name.</p>
            </section>

            <section className={`${card} space-y-4`}>
              <h2 className="text-sm font-semibold text-neutral-900">Bot settings</h2>
              <Toggle on={shown.enabled} onChange={(v) => edit({ enabled: v })} label="Answer when tagged" hint="Off means it stays silent everywhere. Reminders and birthday wishes below have their own switches." />
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-neutral-600">Church name (used on posters and in replies)</span>
                <input value={shown.churchName} onChange={(e) => edit({ churchName: e.target.value })} maxLength={80} className={input} placeholder="Faith Alive Family Church" />
              </label>
              <div>
                <span className="mb-1 block text-xs font-medium text-neutral-600">Groups it answers in</span>
                {!connected ? (
                  <p className="text-sm text-neutral-500">Link the number to choose groups.</p>
                ) : groups.isPending ? (
                  <p className="text-sm text-neutral-500">Loading groups…</p>
                ) : (
                  <div className="max-h-52 space-y-1 overflow-y-auto rounded-xl border border-neutral-200 p-2">
                    {groupList.length === 0 && <p className="px-2 py-1 text-sm text-neutral-500">The number isn’t in any group yet.</p>}
                    {groupList.map((g) => {
                      const on = chosen.some((c) => c.id === g.id);
                      return (
                        <label key={g.id} className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-neutral-50">
                          <input type="checkbox" checked={on} onChange={() => edit({ groups: on ? chosen.filter((c) => c.id !== g.id) : [...chosen, { id: g.id, name: g.name }] })} className="h-4 w-4 accent-orange-600" />
                          <span className="min-w-0 flex-1 truncate">{g.name}</span>
                          <span className="text-xs text-neutral-400">{g.size}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-neutral-600">What else should it know?</span>
                <textarea
                  value={shown.about}
                  onChange={(e) => edit({ about: e.target.value })}
                  maxLength={6000}
                  rows={7}
                  className={input}
                  placeholder={"Sunday service: 9am at 12 Grace Road, Ikeja.\nMidweek service: Wednesday 6pm.\nChurch office: 0800 000 0000, open Mon–Fri 9–4.\nDress code: smart casual."}
                />
                <span className="mt-1 block text-xs text-neutral-500">It answers only from this, your services, events and recent announcements, and says so when it doesn’t know. It never makes up times or numbers.</span>
              </label>
            </section>

            <section className={`${card} space-y-4`}>
              <h2 className="text-sm font-semibold text-neutral-900">Posts by itself</h2>
              <Toggle on={shown.reminders.enabled} onChange={(v) => edit({ reminders: { ...shown.reminders, enabled: v } })} label="Service and event reminders" hint="For services (with a date) and the events below." />
              {shown.reminders.enabled && (
                <div className="space-y-3 rounded-xl bg-neutral-50 p-4">
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-neutral-600">Post them in</span>
                    {groupSelect(shown.reminders.groupId, (id) => edit({ reminders: { ...shown.reminders, groupId: id } }))}
                  </label>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Toggle on={shown.reminders.dayBefore} onChange={(v) => edit({ reminders: { ...shown.reminders, dayBefore: v } })} label="The day before" />
                      <select value={shown.reminders.hour} onChange={(e) => edit({ reminders: { ...shown.reminders, hour: Number(e.target.value) } })} className={input} disabled={!shown.reminders.dayBefore}>
                        {Array.from({ length: 24 }, (_, h) => (
                          <option key={h} value={h}>
                            {hourLabel(h)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <Toggle on={shown.reminders.sameDay} onChange={(v) => edit({ reminders: { ...shown.reminders, sameDay: v } })} label="On the day" />
                      <select value={shown.reminders.sameDayHour} onChange={(e) => edit({ reminders: { ...shown.reminders, sameDayHour: Number(e.target.value) } })} className={input} disabled={!shown.reminders.sameDay}>
                        {Array.from({ length: 20 }, (_, h) => (
                          <option key={h} value={h}>
                            {hourLabel(h)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}
              <Toggle on={shown.birthdays.enabled} onChange={(v) => edit({ birthdays: { ...shown.birthdays, enabled: v } })} label="Birthday wishes" hint="Wishes members from the birthday list, tagging them when their number is known." />
              {shown.birthdays.enabled && (
                <div className="space-y-3 rounded-xl bg-neutral-50 p-4">
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-neutral-600">Post them in</span>
                    {groupSelect(shown.birthdays.groupId, (id) => edit({ birthdays: { ...shown.birthdays, groupId: id } }))}
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-neutral-600">At</span>
                    <select value={shown.birthdays.hour} onChange={(e) => edit({ birthdays: { ...shown.birthdays, hour: Number(e.target.value) } })} className={input}>
                      {Array.from({ length: 24 }, (_, h) => (
                        <option key={h} value={h}>
                          {hourLabel(h)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Toggle on={shown.birthdays.poster} onChange={(v) => edit({ birthdays: { ...shown.birthdays, poster: v } })} label="Send a birthday picture with the wish" />
                </div>
              )}
              <div className="flex items-center gap-3 pt-1">
                <button onClick={() => save.mutate(shown)} disabled={!dirty || save.isPending} className={primary}>
                  {save.isPending ? <Loader2 size={15} className="animate-spin" /> : !dirty && save.isSuccess ? <Check size={15} /> : null} {save.isPending ? "Saving…" : dirty ? "Save changes" : "Saved"}
                </button>
                {dirty && (
                  <button onClick={() => setForm(null)} className="text-sm font-medium text-neutral-500 hover:text-neutral-800">
                    Discard
                  </button>
                )}
              </div>
              {save.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{save.error.message}</p>}
            </section>
          </div>

          <div className="space-y-5">
            <TryIt />
            <Events events={events.data} error={events.error?.message} />
            <Members members={members.data} error={members.error?.message} />
          </div>
        </div>
      )}
    </main>
  );
}

// Asks the bot something as a member would, without posting or saving anything.
function TryIt() {
  const [text, setText] = useState("");
  const [asked, setAsked] = useState("");
  const [answer, setAnswer] = useState<BotAnswer | null>(null);
  const ask = useMutation({
    mutationFn: (t: string) => askBot(t),
    onSuccess: (a, t) => {
      setAnswer(a);
      setAsked(t);
    },
  });
  const go = () => {
    const t = text.trim();
    if (t && !ask.isPending) ask.mutate(t);
  };
  return (
    <section className={card}>
      <h2 className="text-sm font-semibold text-neutral-900">Try it</h2>
      <p className="mt-1 text-xs text-neutral-500">See what it would say. Nothing is sent to WhatsApp or saved.</p>
      <div className="mt-3 flex gap-2">
        <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && go()} maxLength={500} className={input} placeholder="When is the next service? · I’ll be attending the retreat · my birthday is 12 March" />
        <button onClick={go} disabled={!text.trim() || ask.isPending} className={primary} aria-label="Ask">
          {ask.isPending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
        </button>
      </div>
      {ask.error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{ask.error.message}</p>}
      {answer && (
        <div className="mt-4 space-y-2">
          <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-orange-50 px-3.5 py-2 text-sm text-neutral-800">{asked}</p>
          <div className="w-fit max-w-[85%] rounded-2xl rounded-bl-md bg-neutral-100 px-3.5 py-2 text-sm whitespace-pre-line text-neutral-900">
            {answer.image && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={answer.image} alt="Poster the bot would send" className="mb-2 w-56 rounded-lg" />
            )}
            {answer.reply}
          </div>
          {answer.action === "attend" && <p className="text-xs text-neutral-500">In a group this would also count them as attending.</p>}
          {answer.action === "birthday" && answer.birthday && <p className="text-xs text-neutral-500">In a group this would remember the birthday: {answer.birthday}.</p>}
        </div>
      )}
    </section>
  );
}

function Events({ events, error }: { events?: { id: string; title: string; date: string; time: string; location: string; description: string; attending: string[] }[]; error?: string }) {
  const qc = useQueryClient();
  const blank = { title: "", date: "", time: "", location: "", description: "" };
  const [f, setF] = useState(blank);
  const add = useMutation({
    mutationFn: () => addBotEvent(f),
    onSuccess: () => {
      setF(blank);
      void qc.invalidateQueries({ queryKey: ["bot", "events"] });
    },
  });
  const del = useMutation({ mutationFn: deleteBotEvent, onSuccess: () => qc.invalidateQueries({ queryKey: ["bot", "events"] }) });
  return (
    <section className={card}>
      <h2 className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
        <CalendarDays size={16} className="text-orange-600" /> Events
      </h2>
      <p className="mt-1 text-xs text-neutral-500">Retreats, youth nights, conferences… the bot tells people about these, reminds them, and takes “I’ll be attending”.</p>
      <div className="mt-4 space-y-2">
        {error ? <p className="text-sm text-red-700">{error}</p> : !events ? null : events.length === 0 ? <p className="text-sm text-neutral-500">No events yet.</p> : null}
        {events?.map((e) => (
          <div key={e.id} className="flex items-start gap-3 rounded-xl border border-neutral-200 p-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-neutral-900">{e.title}</p>
              <p className="text-xs text-neutral-500">{[niceDate(e.date), e.time, e.location].filter(Boolean).join(" · ")}</p>
              {e.attending.length > 0 && (
                <p className="mt-1 text-xs text-green-700">
                  {e.attending.length} attending: {e.attending.slice(0, 6).join(", ")}
                  {e.attending.length > 6 ? "…" : ""}
                </p>
              )}
            </div>
            <button onClick={() => window.confirm(`Delete “${e.title}”?`) && del.mutate(e.id)} aria-label={`Delete ${e.title}`} className="rounded-lg p-2 text-neutral-400 hover:bg-red-50 hover:text-red-600">
              <Trash2 size={15} />
            </button>
          </div>
        ))}
      </div>
      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          add.mutate();
        }}
        className="mt-4 grid gap-2 sm:grid-cols-2"
      >
        <input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} className={`${input} sm:col-span-2`} placeholder="Event name" maxLength={120} required />
        <input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} className={input} required />
        <input value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} className={input} placeholder="Time, e.g. 5pm" maxLength={60} />
        <input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} className={`${input} sm:col-span-2`} placeholder="Where" maxLength={160} />
        <textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} className={`${input} sm:col-span-2`} rows={2} placeholder="A line or two the bot can tell people" maxLength={1500} />
        <div className="sm:col-span-2">
          <button type="submit" disabled={add.isPending} className={primary}>
            {add.isPending ? <Loader2 size={15} className="animate-spin" /> : null} Add event
          </button>
          {add.error && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{add.error.message}</p>}
        </div>
      </form>
    </section>
  );
}

function Members({ members, error }: { members?: { id: string; name: string; month: number; day: number; hasNumber: boolean }[]; error?: string }) {
  const qc = useQueryClient();
  const blank = { name: "", month: "1", day: "", phone: "" };
  const [f, setF] = useState(blank);
  const add = useMutation({
    mutationFn: () => addBotMember({ name: f.name, month: Number(f.month), day: Number(f.day), phone: f.phone || undefined }),
    onSuccess: () => {
      setF(blank);
      void qc.invalidateQueries({ queryKey: ["bot", "members"] });
    },
  });
  const del = useMutation({ mutationFn: deleteBotMember, onSuccess: () => qc.invalidateQueries({ queryKey: ["bot", "members"] }) });
  return (
    <section className={card}>
      <h2 className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
        <Cake size={16} className="text-orange-600" /> Birthdays
      </h2>
      <p className="mt-1 text-xs text-neutral-500">Members can also tell the bot in the group (“@bot my birthday is 12 March”). Add a phone number with the country code and the bot tags them in the wish.</p>
      <div className="mt-4 max-h-72 space-y-1 overflow-y-auto">
        {error ? <p className="text-sm text-red-700">{error}</p> : !members ? null : members.length === 0 ? <p className="text-sm text-neutral-500">No birthdays yet.</p> : null}
        {members?.map((m) => (
          <div key={m.id} className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-neutral-50">
            <span className="w-24 shrink-0 text-xs font-medium text-neutral-500">
              {m.day} {MONTHS[m.month - 1].slice(0, 3)}
            </span>
            <span className="min-w-0 flex-1 truncate text-sm text-neutral-900">{m.name}</span>
            {m.hasNumber && <span className="text-[11px] text-green-700">can tag</span>}
            <button onClick={() => window.confirm(`Remove ${m.name}?`) && del.mutate(m.id)} aria-label={`Remove ${m.name}`} className="rounded-lg p-2 text-neutral-400 hover:bg-red-50 hover:text-red-600">
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>
      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          add.mutate();
        }}
        className="mt-4 grid grid-cols-[1fr_auto_5rem] gap-2"
      >
        <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={input} placeholder="Name" maxLength={80} required />
        <select value={f.month} onChange={(e) => setF({ ...f, month: e.target.value })} className={input} aria-label="Month">
          {MONTHS.map((m, i) => (
            <option key={m} value={i + 1}>
              {m}
            </option>
          ))}
        </select>
        <input type="number" min={1} max={31} value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} className={input} placeholder="Day" required />
        <input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} className={`${input} col-span-2`} placeholder="Phone with country code (optional)" inputMode="numeric" />
        <button type="submit" disabled={add.isPending} className={primary}>
          Add
        </button>
        {add.error && <p className="col-span-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{add.error.message}</p>}
      </form>
    </section>
  );
}

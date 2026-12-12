"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Loader2, Trash2, Users } from "lucide-react";
import { getGroupMembers, type BotGroup } from "@/lib/churchBot";
import { whatsappGroups } from "@/lib/whatsapp";
import { blankGroup, card, ErrorNote, HourSelect, iconBtn, input, noPersist, showNumber, Toggle, type SettingsCtx } from "./ui";

export function GroupsTab({ ctx }: { ctx: SettingsCtx }) {
  const { shown, edit, editGroup, connected } = ctx;
  const groups = useQuery({ queryKey: ["bot", "groups"], queryFn: whatsappGroups, enabled: connected, meta: noPersist });
  const waList = groups.data ?? [];
  const added = new Set(shown.groups.map((g) => g.id));
  const available = waList.filter((g) => !added.has(g.id));
  const sizes = new Map(waList.map((g) => [g.id, g.size]));
  const [open, setOpen] = useState<string | null>(null);

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-4">
        {shown.groups.length === 0 && (
          <section className={card}>
            <p className="text-sm text-neutral-600">{connected ? "Choose the groups the bot is in on the right. Each one then gets its own settings: how it talks, what it knows, and its own reminders and birthday wishes." : "Link the WhatsApp number on the Setup tab first, then choose the groups here."}</p>
          </section>
        )}
        {shown.groups.map((g) => (
          <GroupCard
            key={g.id}
            group={g}
            size={sizes.get(g.id)}
            open={open === g.id}
            onToggle={() => setOpen(open === g.id ? null : g.id)}
            onChange={(patch) => editGroup(g.id, patch)}
            onRemove={() => window.confirm(`Take the bot out of “${g.name || "this group"}” here? It stops answering and posting there. (It stays in the WhatsApp group.)`) && edit({ groups: shown.groups.filter((x) => x.id !== g.id) })}
            canListMembers={connected}
          />
        ))}
      </div>

      <section className={`${card} h-fit`}>
        <h2 className="text-sm font-semibold text-neutral-900">Add a group</h2>
        <p className="mt-1 text-xs text-neutral-500">The groups the church number is in. Add the number to a WhatsApp group first and it appears here.</p>
        {!connected ? (
          <p className="mt-3 text-sm text-neutral-500">Link the number to see its groups.</p>
        ) : groups.isPending ? (
          <p className="mt-3 flex items-center gap-2 text-sm text-neutral-500">
            <Loader2 size={14} className="animate-spin" /> Loading groups…
          </p>
        ) : groups.error ? (
          <p className="mt-3 text-sm text-red-700">{groups.error.message}</p>
        ) : available.length === 0 ? (
          <p className="mt-3 text-sm text-neutral-500">{waList.length === 0 ? "The number isn’t in any group yet." : "Every group is already added."}</p>
        ) : (
          <div className="mt-3 max-h-80 space-y-1 overflow-y-auto">
            {available.map((g) => (
              <button
                key={g.id}
                onClick={() => {
                  edit({ groups: [...shown.groups, blankGroup(g.id, g.name)] });
                  setOpen(g.id);
                }}
                className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-neutral-50"
              >
                <span className="min-w-0 flex-1 truncate">{g.name}</span>
                <span className="text-xs text-neutral-400">{g.size}</span>
                <span className="text-xs font-semibold text-orange-600">Add</span>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function GroupCard({ group: g, size, open, onToggle, onChange, onRemove, canListMembers }: { group: BotGroup; size?: number; open: boolean; onToggle: () => void; onChange: (p: Partial<BotGroup>) => void; onRemove: () => void; canListMembers: boolean }) {
  const r = g.reminders;
  const b = g.birthdays;
  const setR = (p: Partial<BotGroup["reminders"]>) => onChange({ reminders: { ...r, ...p } });
  const setB = (p: Partial<BotGroup["birthdays"]>) => onChange({ birthdays: { ...b, ...p } });
  const summary = [g.enabled ? "answers when tagged" : "silent", r.enabled ? "reminders on" : "", b.enabled ? "birthdays on" : ""].filter(Boolean).join(" · ");
  return (
    <section className={card}>
      <div className="flex items-center gap-3">
        <button onClick={onToggle} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-expanded={open}>
          <ChevronDown size={16} className={`shrink-0 text-neutral-400 transition-transform ${open ? "" : "-rotate-90"}`} />
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-neutral-900">{g.name || g.id}</span>
            <span className="block truncate text-xs text-neutral-500">
              {size !== undefined ? `${size} members · ` : ""}
              {summary}
            </span>
          </span>
        </button>
        <button onClick={onRemove} aria-label={`Remove ${g.name}`} className={iconBtn}>
          <Trash2 size={15} />
        </button>
      </div>

      {open && (
        <div className="mt-5 space-y-5 border-t border-neutral-100 pt-5">
          {g.pausedUntil && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <span>Automatic reminders are on hold here until {new Date(g.pausedUntil).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} (a pastor or the admin asked).</span>
              <button type="button" onClick={() => onChange({ pausedUntil: null })} className="font-semibold text-amber-900 underline">
                Resume now
              </button>
            </div>
          )}
          <Toggle on={g.enabled} onChange={(v) => onChange({ enabled: v })} label="Answer when tagged here" hint="Off keeps it quiet in this group (reminders and wishes below still follow their own switches)." />
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-neutral-600">How should it talk in this group?</span>
            <textarea value={g.style} onChange={(e) => onChange({ style: e.target.value })} maxLength={800} rows={3} className={input} placeholder="First timers group: be extra welcoming, keep it simple, explain where to park and who to ask for. / Leaders group: short and formal." />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-neutral-600">What should it know only for this group?</span>
            <textarea value={g.about} onChange={(e) => onChange({ about: e.target.value })} maxLength={3000} rows={4} className={input} placeholder="First timers meet at the Welcome Desk by the main door. Children’s church is upstairs." />
          </label>

          <div className="space-y-3 rounded-xl bg-neutral-50 p-4">
            <Toggle on={r.enabled} onChange={(v) => setR({ enabled: v })} label="Service and event reminders" hint="Weekly services, dated services and events. Choose which events go to which groups on the Services & events tab." />
            {r.enabled && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Toggle on={r.dayBefore} onChange={(v) => setR({ dayBefore: v })} label="The day before" />
                    <HourSelect value={r.hour} onChange={(h) => setR({ hour: h })} disabled={!r.dayBefore} label="Day-before time" />
                  </div>
                  <div className="space-y-1.5">
                    <Toggle on={r.sameDay} onChange={(v) => setR({ sameDay: v })} label="On the day" />
                    <HourSelect value={r.sameDayHour} onChange={(h) => setR({ sameDayHour: h })} max={19} disabled={!r.sameDay} label="Same-day time" />
                  </div>
                </div>
                <Toggle on={r.image} onChange={(v) => setR({ image: v })} label="Send the content calendar’s picture with a service reminder" hint="If a picture is scheduled for that day on the content calendar, it goes with the reminder." />
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-neutral-600">A line added to this group’s reminders</span>
                  <input value={r.note} onChange={(e) => setR({ note: e.target.value })} maxLength={300} className={input} placeholder="First timers: come and meet us at the Welcome Desk! 🤝" />
                </label>
              </>
            )}
          </div>

          <div className="space-y-3 rounded-xl bg-neutral-50 p-4">
            <Toggle on={b.enabled} onChange={(v) => setB({ enabled: v })} label="Birthday wishes" hint="Wishes members from the Birthdays list, tagging them when their number is known." />
            {b.enabled && (
              <>
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-neutral-600">At</span>
                  <HourSelect value={b.hour} onChange={(h) => setB({ hour: h })} label="Birthday wish time" />
                </label>
                <Toggle on={b.poster} onChange={(v) => setB({ poster: v })} label="Send a birthday picture with the wish" />
              </>
            )}
          </div>

          {canListMembers && <Members groupId={g.id} />}
        </div>
      )}
    </section>
  );
}

// Who is in the group (their numbers), as WhatsApp shows them.
function Members({ groupId }: { groupId: string }) {
  const [show, setShow] = useState(false);
  const [q, setQ] = useState("");
  const members = useQuery({ queryKey: ["bot", "group-members", groupId], queryFn: () => getGroupMembers(groupId), enabled: show, meta: noPersist });
  const list = (members.data?.members ?? []).filter((m) => !q.trim() || `${m.name} ${m.phone}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div>
      <button onClick={() => setShow(!show)} className="inline-flex items-center gap-2 text-sm font-medium text-neutral-700 hover:text-neutral-900">
        <Users size={15} /> {show ? "Hide members" : "Show members and numbers"}
      </button>
      {show && (
        <div className="mt-3">
          {members.isPending ? (
            <p className="flex items-center gap-2 text-sm text-neutral-500">
              <Loader2 size={14} className="animate-spin" /> Loading…
            </p>
          ) : members.error ? (
            <ErrorNote>{members.error.message}</ErrorNote>
          ) : (
            <>
              <p className="mb-2 text-xs text-neutral-500">
                {members.data.total} members{members.data.hidden ? `, ${members.data.hidden} whose number WhatsApp doesn’t show (they are still tagged by “everyone”, and show by name once they have written in the group)` : ""}.
              </p>
              <input value={q} onChange={(e) => setQ(e.target.value)} className={`${input} mb-2`} placeholder="Search a number or name" />
              <div className="max-h-56 space-y-0.5 overflow-y-auto rounded-xl border border-neutral-200 p-1.5">
                {list.length === 0 && <p className="px-2 py-1 text-sm text-neutral-500">Nobody matches.</p>}
                {list.map((m) => (
                  <p key={m.jid} className="flex items-center gap-2 rounded-lg px-2 py-1 text-sm">
                    <span className="min-w-0 flex-1 truncate text-neutral-900">{m.name || (m.phone ? showNumber(m.phone) : "Number hidden")}</span>
                    {m.name && <span className="text-xs text-neutral-500">{m.phone ? showNumber(m.phone) : "number hidden"}</span>}
                    {m.admin && <span className="rounded bg-neutral-100 px-1.5 text-[10px] font-semibold text-neutral-500">admin</span>}
                  </p>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

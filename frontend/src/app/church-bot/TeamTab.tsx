"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Crown, Loader2, Plus, ShieldCheck, StickyNote, Trash2, Users } from "lucide-react";
import { addBotNote, deleteBotNote, getBotNotes, updateBotNote, type BotDepartment, type BotPersonEntry, type PersonRef } from "@/lib/churchBot";
import { hasPerson, MemberChooser, noPerson, PersonPicker, refLabel } from "./PersonPicker";
import { card, ErrorNote, ghost, iconBtn, input, noPersist, primary, type SettingsCtx } from "./ui";

const SUGGESTED_AREAS = ["Ushering", "Media", "Children’s church", "Welfare", "Finance", "Prayer", "Counselling", "Music & choir", "Protocol & security"];
const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now() + Math.random()));

export function TeamTab({ ctx }: { ctx: SettingsCtx }) {
  const { shown, edit, connected } = ctx;
  const { people, departments, groups } = shown;
  const [adding, setAdding] = useState<"pastor" | "admin" | null>(null);

  const setPerson = (id: string, patch: Partial<BotPersonEntry>) => edit({ people: people.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  const addPerson = (role: "pastor" | "admin", ref: PersonRef) => {
    if (people.some((p) => (ref.phone && p.phone === ref.phone) || (ref.jid && p.jid === ref.jid))) return;
    edit({ people: [...people, { id: newId(), role, ...ref }] });
  };
  const setDept = (id: string, patch: Partial<BotDepartment>) => edit({ departments: departments.map((d) => (d.id === id ? { ...d, ...patch } : d)) });
  const addDept = (name = "") => edit({ departments: [...departments, { id: newId(), name, covers: "", contact: noPerson, accountable: noPerson }] });

  const pastors = people.filter((p) => p.role === "pastor");
  const admins = people.filter((p) => p.role === "admin");
  const unowned = departments.filter((d) => d.name && !hasPerson(d.contact) && !hasPerson(d.accountable));

  return (
    <div className="space-y-5">
      <section className={card}>
        <h2 className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
          <Crown size={16} className="text-orange-600" /> Pastors and admin
        </h2>
        <p className="mt-1 max-w-3xl text-xs text-neutral-500">
          The bot knows who someone is from their WhatsApp number, never from what they say. A <strong>pastor’s</strong> word is final: the bot accepts a pastor’s corrections, remembers them, and never argues. The <strong>admin</strong> runs the bot: tell it to “apologise to the pastor”, “pin this”, “announce…”, “hold the reminders”. A pastor’s word comes before the admin’s. Everyone else can only ask questions.
        </p>
        <div className="mt-4 space-y-2">
          {people.length === 0 && <p className="text-sm text-neutral-500">Nobody yet. Add yourself as the admin and your pastors below, or nobody can give the bot instructions.</p>}
          {people.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-neutral-200 p-2.5">
              <input value={p.name} onChange={(e) => setPerson(p.id, { name: e.target.value })} className={`${input} min-w-40 flex-1`} placeholder="Name" maxLength={80} aria-label="Name" />
              <span className="text-xs text-neutral-500">{p.phone ? refLabel({ ...p, name: "" }) : "number hidden"}</span>
              <div className="flex overflow-hidden rounded-lg border border-neutral-200 text-xs font-semibold" role="group" aria-label="Role">
                {(["pastor", "admin"] as const).map((r) => (
                  <button key={r} type="button" onClick={() => setPerson(p.id, { role: r })} className={`px-3 py-1.5 ${p.role === r ? "bg-orange-600 text-[#ffffff]" : "bg-white text-neutral-600 hover:bg-neutral-50"}`}>
                    {r === "pastor" ? "Pastor" : "Admin"}
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => window.confirm(`Remove ${p.name || "this person"}? They go back to being an ordinary member.`) && edit({ people: people.filter((x) => x.id !== p.id) })} aria-label={`Remove ${p.name || "person"}`} className={iconBtn}>
                <Trash2 size={15} />
              </button>
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => setAdding(adding === "pastor" ? null : "pastor")} className={ghost}>
            <Plus size={14} /> Add a pastor
          </button>
          <button type="button" onClick={() => setAdding(adding === "admin" ? null : "admin")} className={ghost}>
            <Plus size={14} /> Add an admin
          </button>
        </div>
        {adding && (
          <MemberChooser
            groups={groups}
            connected={connected}
            onClose={() => setAdding(null)}
            onPick={(ref) => {
              addPerson(adding, ref);
              setAdding(null);
            }}
          />
        )}
        {people.length > 0 && admins.length === 0 && <p className="mt-3 text-xs text-amber-700">There is no admin yet, so questions the bot can’t place have nobody to go to. Add yourself as the admin.</p>}
        {people.length > 0 && pastors.length === 0 && <p className="mt-1 text-xs text-neutral-500">No pastor added yet.</p>}
      </section>

      <section className={card}>
        <h2 className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
          <Users size={16} className="text-orange-600" /> Departments &amp; topics
        </h2>
        <p className="mt-1 max-w-3xl text-xs text-neutral-500">
          When someone asks about something the bot can’t answer, it brings in the right person: it tags the <strong>contact</strong> (and the <strong>accountable</strong> person, who answers for that area). Counselling and doctrine always go to the pastors. A topic with nobody set goes to the admin.
        </p>
        {unowned.length > 0 && (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Who should take responsibility for {unowned.map((d) => d.name).join(", ")}? Nobody is set, so those questions go to the admin.
          </p>
        )}
        <div className="mt-4 space-y-3">
          {departments.length === 0 && <p className="text-sm text-neutral-500">No topics yet. Add the areas of church life people ask about.</p>}
          {departments.map((d) => (
            <div key={d.id} className="space-y-3 rounded-xl border border-neutral-200 p-3.5">
              <div className="flex items-center gap-2">
                <input value={d.name} onChange={(e) => setDept(d.id, { name: e.target.value })} className={`${input} font-medium`} placeholder="Area, e.g. Ushering" maxLength={60} aria-label="Area name" />
                <button type="button" onClick={() => window.confirm(`Remove “${d.name || "this topic"}”?`) && edit({ departments: departments.filter((x) => x.id !== d.id) })} aria-label={`Remove ${d.name || "topic"}`} className={iconBtn}>
                  <Trash2 size={15} />
                </button>
              </div>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-neutral-600">What it covers (so the bot knows which questions belong here)</span>
                <textarea value={d.covers} onChange={(e) => setDept(d.id, { covers: e.target.value })} rows={2} maxLength={400} className={input} placeholder="The kinds of questions that belong here, e.g. cameras, sound, slides" />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <PersonPicker label="Contact person" value={d.contact} onChange={(c) => setDept(d.id, { contact: c })} groups={groups} connected={connected} />
                <PersonPicker label="Accountable (optional)" value={d.accountable} onChange={(a) => setDept(d.id, { accountable: a })} groups={groups} connected={connected} />
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => addDept()} className={ghost}>
            <Plus size={14} /> Add a topic
          </button>
          {SUGGESTED_AREAS.filter((n) => !departments.some((d) => d.name.toLowerCase() === n.toLowerCase())).slice(0, 6).map((n) => (
            <button key={n} type="button" onClick={() => addDept(n)} className="rounded-full border border-neutral-200 px-3 py-1 text-xs text-neutral-600 hover:border-orange-300 hover:text-orange-700">
              + {n}
            </button>
          ))}
        </div>
      </section>

      <NotesSection />
    </div>
  );
}

// What the pastors and admin have told the bot ("every 2nd Sunday is communion Sunday"): kept, shown here, and easy to switch off.
function NotesSection() {
  const qc = useQueryClient();
  const notes = useQuery({ queryKey: ["bot", "notes"], queryFn: getBotNotes, meta: noPersist });
  const [text, setText] = useState("");
  const [role, setRole] = useState<"pastor" | "admin">("pastor");
  const refresh = () => qc.invalidateQueries({ queryKey: ["bot", "notes"] });
  const add = useMutation({
    mutationFn: () => addBotNote({ text: text.trim(), role }),
    onSuccess: () => {
      setText("");
      void refresh();
    },
  });
  const toggle = useMutation({ mutationFn: (n: { id: string; active: boolean }) => updateBotNote(n.id, { active: n.active }), onSuccess: refresh });
  const del = useMutation({ mutationFn: deleteBotNote, onSuccess: refresh });
  return (
    <section className={card}>
      <h2 className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
        <StickyNote size={16} className="text-orange-600" /> What the bot has been told
      </h2>
      <p className="mt-1 max-w-3xl text-xs text-neutral-500">When a pastor or the admin tells the bot a fact or a correction in a group, it is remembered here and used in every answer, a pastor’s above the admin’s. Switch one off if it is no longer true.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim() && !add.isPending) add.mutate();
        }}
        className="mt-4 flex flex-wrap gap-2"
      >
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={400} className={`${input} min-w-60 flex-1`} placeholder="Tell it something: The carol service is on 20 December at 5pm." />
        <select value={role} onChange={(e) => setRole(e.target.value as "pastor" | "admin")} className={`${input} w-auto`} aria-label="Told by">
          <option value="pastor">From a pastor</option>
          <option value="admin">From the admin</option>
        </select>
        <button type="submit" disabled={!text.trim() || add.isPending} className={primary}>
          {add.isPending ? <Loader2 size={15} className="animate-spin" /> : <ShieldCheck size={15} />} Remember
        </button>
      </form>
      <div className="mt-3">
        <ErrorNote>{add.error?.message || toggle.error?.message || del.error?.message}</ErrorNote>
      </div>
      <div className="mt-3 space-y-1.5">
        {notes.isPending ? (
          <Loader2 size={15} className="animate-spin text-neutral-400" />
        ) : notes.error ? (
          <p className="text-sm text-red-700">{notes.error.message}</p>
        ) : notes.data.length === 0 ? (
          <p className="text-sm text-neutral-500">Nothing yet.</p>
        ) : (
          notes.data.map((n) => (
            <div key={n.id} className={`flex items-start gap-3 rounded-xl border p-3 ${n.active ? "border-neutral-200" : "border-neutral-100 bg-neutral-50"}`}>
              <div className="min-w-0 flex-1">
                <p className={`text-sm ${n.active ? "text-neutral-900" : "text-neutral-400 line-through"}`}>{n.text}</p>
                <p className="mt-0.5 text-xs text-neutral-500">
                  <span className={`mr-1.5 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${n.role === "pastor" ? "bg-orange-100 text-orange-700" : "bg-neutral-100 text-neutral-500"}`}>{n.role}</span>
                  {n.byName ? `${n.byName} · ` : ""}
                  {new Date(n.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                </p>
              </div>
              <button type="button" onClick={() => toggle.mutate({ id: n.id, active: !n.active })} className="shrink-0 text-xs font-semibold text-orange-600 hover:underline">
                {n.active ? "Switch off" : "Switch on"}
              </button>
              <button type="button" onClick={() => window.confirm("Delete this note?") && del.mutate(n.id)} aria-label="Delete note" className={iconBtn}>
                <Trash2 size={14} />
              </button>
            </div>
          ))
        )}
      </div>
    </section>
  );
}

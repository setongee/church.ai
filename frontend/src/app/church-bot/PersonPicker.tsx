"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, UserRound, X } from "lucide-react";
import { getGroupMembers, type BotGroup, type PersonRef } from "@/lib/churchBot";
import { ErrorNote, input, noPersist, showNumber } from "./ui";

export const noPerson: PersonRef = { name: "", phone: "", jid: "" };
export const hasPerson = (p?: PersonRef | null) => Boolean(p && (p.phone || p.jid));
export const refLabel = (p: PersonRef) => p.name || (p.phone ? showNumber(p.phone) : p.jid ? "Number hidden" : "Not set");

// Choose someone from a WhatsApp group's members, or type a number. Members show the name the bot has seen them use in the group
// (people who have never written there show as a number, or "Number hidden").
export function MemberChooser({ groups, connected, onPick, onClose }: { groups: BotGroup[]; connected: boolean; onPick: (p: PersonRef) => void; onClose: () => void }) {
  const [groupId, setGroupId] = useState(groups[0]?.id ?? "");
  const [q, setQ] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const members = useQuery({ queryKey: ["bot", "group-members", groupId], queryFn: () => getGroupMembers(groupId), enabled: connected && Boolean(groupId), meta: noPersist });
  const list = (members.data?.members ?? []).filter((m) => !q.trim() || `${m.name} ${m.phone}`.toLowerCase().includes(q.trim().toLowerCase()));
  const digits = phone.replace(/\D/g, "");
  return (
    <div className="mt-2 space-y-3 rounded-xl border border-neutral-200 bg-white p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-neutral-600">Pick from a group</p>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100">
          <X size={14} />
        </button>
      </div>
      {!connected || groups.length === 0 ? (
        <p className="text-xs text-neutral-500">{connected ? "Add a group on the Groups tab first, or type a number below." : "Link the WhatsApp number on the Setup tab to pick from a group, or type a number below."}</p>
      ) : (
        <>
          {groups.length > 1 && (
            <select value={groupId} onChange={(e) => setGroupId(e.target.value)} className={input} aria-label="Group">
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name || g.id}
                </option>
              ))}
            </select>
          )}
          <input value={q} onChange={(e) => setQ(e.target.value)} className={input} placeholder="Search a name or number" />
          {members.isPending ? (
            <p className="flex items-center gap-2 text-sm text-neutral-500">
              <Loader2 size={14} className="animate-spin" /> Loading…
            </p>
          ) : members.error ? (
            <ErrorNote>{members.error.message}</ErrorNote>
          ) : (
            <div className="max-h-52 space-y-0.5 overflow-y-auto rounded-xl border border-neutral-200 p-1">
              {list.length === 0 && <p className="px-2 py-1 text-sm text-neutral-500">Nobody matches.</p>}
              {list.map((m) => (
                <button key={m.jid} type="button" onClick={() => onPick({ name: m.name, phone: m.phone, jid: m.jid })} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-orange-50">
                  <UserRound size={14} className="shrink-0 text-neutral-400" />
                  <span className="min-w-0 flex-1 truncate text-neutral-900">{m.name || (m.phone ? showNumber(m.phone) : "Name not seen yet")}</span>
                  <span className="shrink-0 text-xs text-neutral-500">{m.name ? (m.phone ? showNumber(m.phone) : "number hidden") : m.phone ? "" : "number hidden"}</span>
                  {m.admin && <span className="shrink-0 rounded bg-neutral-100 px-1.5 text-[10px] font-semibold text-neutral-500">group admin</span>}
                </button>
              ))}
            </div>
          )}
          <p className="text-[11px] text-neutral-400">Names appear once someone has written in the group while the bot is on. You can rename anyone after choosing.</p>
        </>
      )}
      <div className="border-t border-neutral-100 pt-3">
        <p className="mb-1.5 text-xs font-medium text-neutral-600">Or type a number</p>
        <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} className={input} placeholder="Name" maxLength={80} />
          <input value={phone} onChange={(e) => setPhone(e.target.value)} className={input} placeholder="08031234567" inputMode="tel" />
          <button type="button" disabled={digits.length < 8} onClick={() => onPick({ name: name.trim(), phone: digits, jid: "" })} className="rounded-xl bg-neutral-900 px-3 text-sm font-semibold text-[#ffffff] hover:bg-neutral-700 disabled:opacity-40">
            Use
          </button>
        </div>
      </div>
    </div>
  );
}

// One person field: who it is now, with a way to change or clear them.
export function PersonPicker({ label, value, onChange, groups, connected }: { label: string; value: PersonRef; onChange: (p: PersonRef) => void; groups: BotGroup[]; connected: boolean }) {
  const [open, setOpen] = useState(false);
  const set = hasPerson(value);
  return (
    <div>
      <span className="mb-1 block text-xs font-medium text-neutral-600">{label}</span>
      {set ? (
        <div className="flex items-center gap-2">
          <input value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} className={input} placeholder="Name" maxLength={80} aria-label={`${label} name`} />
          <span className="shrink-0 text-xs text-neutral-500">{value.phone ? showNumber(value.phone) : "hidden"}</span>
          <button type="button" onClick={() => setOpen(!open)} className="shrink-0 text-xs font-semibold text-orange-600 hover:underline">
            Change
          </button>
          <button type="button" onClick={() => onChange(noPerson)} aria-label={`Clear ${label}`} className="shrink-0 rounded-lg p-1.5 text-neutral-400 hover:bg-red-50 hover:text-red-600">
            <X size={14} />
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setOpen(!open)} className="w-full rounded-xl border border-dashed border-neutral-300 px-3 py-2.5 text-left text-sm text-neutral-500 hover:border-orange-400 hover:text-orange-700">
          Not set · choose someone
        </button>
      )}
      {open && (
        <MemberChooser
          groups={groups}
          connected={connected}
          onClose={() => setOpen(false)}
          onPick={(p) => {
            onChange({ ...p, name: p.name || value.name });
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}

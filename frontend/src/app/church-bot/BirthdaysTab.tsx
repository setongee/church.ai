"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Cake, Trash2 } from "lucide-react";
import { addBotMember, deleteBotMember, getBotMembers } from "@/lib/churchBot";
import { card, ErrorNote, iconBtn, input, MONTHS, noPersist, primary } from "./ui";

export function BirthdaysTab() {
  const qc = useQueryClient();
  const members = useQuery({ queryKey: ["bot", "members"], queryFn: getBotMembers, meta: noPersist });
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
  const list = members.data;
  return (
    <section className={`${card} max-w-2xl`}>
      <h2 className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
        <Cake size={16} className="text-orange-600" /> Birthdays
      </h2>
      <p className="mt-1 text-xs text-neutral-500">Members can tell the bot in a group (“@bot my birthday is 12 March”). Add a phone number with the country code and the bot tags them in the wish. Choose which groups hear the wishes on the Groups tab.</p>
      <div className="mt-4 max-h-80 space-y-1 overflow-y-auto">
        {members.error ? <p className="text-sm text-red-700">{members.error.message}</p> : !list ? null : list.length === 0 ? <p className="text-sm text-neutral-500">No birthdays yet.</p> : null}
        {list?.map((m) => (
          <div key={m.id} className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-neutral-50">
            <span className="w-24 shrink-0 text-xs font-medium text-neutral-500">
              {m.day} {MONTHS[m.month - 1].slice(0, 3)}
            </span>
            <span className="min-w-0 flex-1 truncate text-sm text-neutral-900">{m.name}</span>
            {m.hasNumber && <span className="text-[11px] text-green-700">can tag</span>}
            <button onClick={() => window.confirm(`Remove ${m.name}?`) && del.mutate(m.id)} aria-label={`Remove ${m.name}`} className={iconBtn}>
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
        <div className="col-span-3">
          <ErrorNote>{add.error?.message}</ErrorNote>
        </div>
      </form>
    </section>
  );
}

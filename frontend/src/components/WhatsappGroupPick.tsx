"use client";

import { useEffect, useState } from "react";
import { MessageCircle } from "lucide-react";
import { whatsappGroups, whatsappStatus, type WhatsappGroup } from "@/lib/whatsapp";

export type GroupChoice = { id: string; name: string };

export const sameGroups = (a: GroupChoice[], b: GroupChoice[]) => a.length === b.length && a.every((g) => b.some((x) => x.id === g.id));

// "Also send to WhatsApp": tick any number of groups. They are saved with the post, so the scheduler sends to them when the post
// goes out, and "Post now" sends to them straight after Instagram. Nothing is sent unless a group is ticked.
export function WhatsappGroupPick({ value, onChange, disabled }: { value: GroupChoice[]; onChange: (g: GroupChoice[]) => void; disabled?: boolean }) {
  const [state, setState] = useState<"loading" | "unlinked" | "ready" | "error">("loading");
  const [groups, setGroups] = useState<WhatsappGroup[]>([]);

  useEffect(() => {
    let alive = true;
    whatsappStatus()
      .then(async (s) => {
        if (!alive) return;
        if (s.status !== "connected") return setState("unlinked");
        const g = await whatsappGroups();
        if (!alive) return;
        setGroups(g);
        setState("ready");
      })
      .catch(() => alive && setState("error"));
    return () => {
      alive = false;
    };
  }, []);

  // A group chosen earlier that the number has since left still shows, so it can be unticked.
  const all: GroupChoice[] = [...groups.map((g) => ({ id: g.id, name: g.name })), ...value.filter((v) => !groups.some((g) => g.id === v.id))];
  const sizes = new Map(groups.map((g) => [g.id, g.size]));

  return (
    <div className="rounded-xl border border-neutral-200 p-3">
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">
        <MessageCircle size={14} className="text-green-600" /> Also send to WhatsApp
      </p>
      {state === "loading" && <p className="mt-2 text-sm text-neutral-400">Checking WhatsApp…</p>}
      {state === "unlinked" && <p className="mt-2 text-sm text-neutral-500">{value.length ? `Set for ${value.map((g) => `“${g.name}”`).join(", ")}, but WhatsApp isn’t linked right now. ` : ""}WhatsApp isn’t linked yet. A service manager can link the number on the Church bot page.</p>}
      {state === "error" && <p className="mt-2 text-sm text-neutral-500">Couldn’t reach WhatsApp just now.</p>}
      {state === "ready" && (
        <>
          <div className="mt-2 max-h-44 space-y-0.5 overflow-y-auto">
            {all.length === 0 && <p className="text-sm text-neutral-500">The number isn’t in any group yet.</p>}
            {all.map((g) => {
              const on = value.some((v) => v.id === g.id);
              return (
                <label key={g.id} className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-neutral-50">
                  <input type="checkbox" disabled={disabled} checked={on} onChange={() => onChange(on ? value.filter((v) => v.id !== g.id) : [...value, g])} className="h-4 w-4 accent-orange-600" />
                  <span className="min-w-0 flex-1 truncate">{g.name}</span>
                  {sizes.has(g.id) && <span className="text-xs text-neutral-400">{sizes.get(g.id)}</span>}
                </label>
              );
            })}
          </div>
          <p className="mt-1.5 text-xs text-neutral-400">The same picture or video and caption go to each ticked group right after Instagram.</p>
        </>
      )}
    </div>
  );
}

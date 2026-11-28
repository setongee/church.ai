"use client";

import { useEffect, useState } from "react";
import { MessageCircle } from "lucide-react";
import { whatsappGroups, whatsappStatus, type WhatsappGroup } from "@/lib/whatsapp";

export type GroupChoice = { id: string; name: string } | null;

// "Also send to a WhatsApp group": the group is saved with the post, so the scheduler sends to it when the post goes out, and
// "Post now" sends to it straight after Instagram. Nothing is sent unless a group is chosen.
export function WhatsappGroupPick({ value, onChange, disabled }: { value: GroupChoice; onChange: (g: GroupChoice) => void; disabled?: boolean }) {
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

  return (
    <div className="rounded-xl border border-neutral-200 p-3">
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">
        <MessageCircle size={14} className="text-green-600" /> Also send to WhatsApp
      </p>
      {state === "loading" && <p className="mt-2 text-sm text-neutral-400">Checking WhatsApp…</p>}
      {state === "unlinked" && <p className="mt-2 text-sm text-neutral-500">{value ? `Set for “${value.name}”, but WhatsApp isn’t linked right now. ` : ""}WhatsApp isn’t linked yet. A service manager can link the number from Upload &amp; post.</p>}
      {state === "error" && <p className="mt-2 text-sm text-neutral-500">Couldn’t reach WhatsApp just now.</p>}
      {state === "ready" && (
        <>
          <select
            value={value?.id ?? ""}
            disabled={disabled}
            onChange={(e) => {
              const g = groups.find((x) => x.id === e.target.value);
              onChange(g ? { id: g.id, name: g.name } : null);
            }}
            className="mt-2 w-full rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-neutral-900"
          >
            <option value="">Don’t send to WhatsApp</option>
            {value && !groups.some((g) => g.id === value.id) && <option value={value.id}>{value.name}</option>}
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} ({g.size})
              </option>
            ))}
          </select>
          <p className="mt-1.5 text-xs text-neutral-400">The same picture or video and caption go to this group right after Instagram.</p>
        </>
      )}
    </div>
  );
}

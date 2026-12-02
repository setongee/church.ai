"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Trash2 } from "lucide-react";
import { cancelBotInvite, getBotInvites } from "@/lib/churchBot";
import { card, ErrorNote, HourSelect, iconBtn, noPersist, showNumber, type SettingsCtx } from "./ui";

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });

export function InvitesTab({ ctx }: { ctx: SettingsCtx }) {
  const { shown, edit } = ctx;
  const qc = useQueryClient();
  const invites = useQuery({ queryKey: ["bot", "invites"], queryFn: getBotInvites, meta: noPersist, refetchInterval: 30000 });
  const cancel = useMutation({ mutationFn: cancelBotInvite, onSuccess: () => qc.invalidateQueries({ queryKey: ["bot", "invites"] }) });

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="space-y-5">
        <section className={`${card} space-y-4`}>
          <div>
            <h2 className="text-sm font-semibold text-neutral-900">Invitations by SMS</h2>
            <p className="mt-1 text-xs text-neutral-500">
              Anyone who tags the bot in a group can send it phone numbers: “@bot please remind these people about Sunday service: 0803…, 0805…”. The bot thanks them, asks whether to use each person’s name, then texts an invitation and reminders on its own. Only the group’s admins can also say “remind everybody in the group” (the bot lists who it can text, since WhatsApp hides some numbers, and waits for a yes) or pick a time (“send it at 3pm”). Everyone else’s texts go out at the times below. SMS costs credit: one plan holds up to 40 numbers (400 for an admin texting the group), and one person can have about 150 texts scheduled a day (1,500 for an admin).
            </p>
          </div>
          <div>
            <span className="mb-1.5 block text-xs font-medium text-neutral-600">When the texts go out (church time)</span>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="block">
                <span className="mb-1 block text-[11px] text-neutral-500">Invitation, not before</span>
                <HourSelect value={shown.sms.firstHour} onChange={(h) => edit({ sms: { ...shown.sms, firstHour: h } })} max={20} label="Invitation, not before" />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] text-neutral-500">Evening before</span>
                <HourSelect value={shown.sms.dayBeforeHour} onChange={(h) => edit({ sms: { ...shown.sms, dayBeforeHour: h } })} max={20} label="Evening before" />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] text-neutral-500">Morning of the day</span>
                <HourSelect value={shown.sms.sameDayHour} onChange={(h) => edit({ sms: { ...shown.sms, sameDayHour: h } })} max={19} label="Morning of the day" />
              </label>
            </div>
            <p className="mt-2 text-xs text-neutral-400">Each person gets the invitation first, then a reminder the evening before and one on the morning of the day. Nothing is texted at night.</p>
          </div>
        </section>
      </div>

      <section className={`${card} h-fit`}>
        <h2 className="text-sm font-semibold text-neutral-900">Invitation plans</h2>
        <div className="mt-3 space-y-2">
          {invites.error ? <p className="text-sm text-red-700">{invites.error.message}</p> : !invites.data ? <Loader2 size={15} className="animate-spin text-neutral-400" /> : invites.data.length === 0 ? <p className="text-sm text-neutral-500">None yet. They appear here once someone shares numbers with the bot in a group.</p> : null}
          {invites.data?.map((p) => (
            <div key={p.id} className="rounded-xl border border-neutral-200 p-3">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-neutral-900">{p.title}</p>
                  <p className="text-xs text-neutral-500">
                    {p.when} · asked by {p.requester || "an admin"}
                  </p>
                  <p className="mt-1 text-xs text-neutral-600">{p.contacts.map((c) => c.name || showNumber(c.phone)).join(", ")}</p>
                  <p className="mt-1 text-xs">
                    {p.state === "asking" ? (
                      <span className="text-amber-700">Waiting for them to say whether to use names</span>
                    ) : (
                      <span className="text-neutral-500">
                        <b className="text-green-700">{p.sms.sent} sent</b> · {p.sms.pending} waiting{p.next ? ` (next ${when(p.next)})` : ""}
                        {p.sms.failed ? <span className="text-red-700"> · {p.sms.failed} failed</span> : ""}
                      </span>
                    )}
                  </p>
                </div>
                <button onClick={() => window.confirm(`Cancel the plan for “${p.title}”? Texts not yet sent are dropped.`) && cancel.mutate(p.id)} aria-label={`Cancel ${p.title}`} className={iconBtn}>
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
        <ErrorNote>{cancel.error?.message}</ErrorNote>
      </section>
    </div>
  );
}

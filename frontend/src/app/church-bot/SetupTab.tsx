"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, MessageCircle, Send } from "lucide-react";
import { askBot, type BotAnswer, type BotGroup } from "@/lib/churchBot";
import { whatsappConnect, type WhatsappStatus } from "@/lib/whatsapp";
import { card, ErrorNote, input, primary, Toggle, type SettingsCtx } from "./ui";

export function SetupTab({ ctx, wa }: { ctx: SettingsCtx; wa?: WhatsappStatus }) {
  const { shown, edit, connected } = ctx;
  const qc = useQueryClient();
  const link = useMutation({ mutationFn: whatsappConnect, onSuccess: (s) => qc.setQueryData(["bot", "wa"], s) });
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="space-y-5">
        <section className={card}>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
            <MessageCircle size={16} className="text-green-600" /> WhatsApp number
          </h2>
          {connected ? (
            <p className="mt-2 text-sm text-neutral-600">Linked as +{wa?.number}. The bot answers from this number: people tag it with @ and its name in a group it has been added to.</p>
          ) : wa?.status === "qr" && wa.qr ? (
            <div className="mt-3 flex flex-wrap items-center gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={wa.qr} alt="WhatsApp link code" width={200} height={200} className="rounded-lg border border-neutral-200" />
              <p className="max-w-xs text-sm text-neutral-600">On the phone with the church’s number: WhatsApp → Settings → Linked devices → Link a device, then scan this code.</p>
            </div>
          ) : wa?.status === "connecting" ? (
            <p className="mt-3 flex items-center gap-2 text-sm text-neutral-600">
              <Loader2 size={14} className="animate-spin" /> Connecting…
            </p>
          ) : (
            <div className="mt-2">
              <p className="text-sm text-neutral-600">{wa?.error || "Link the number once; it stays linked."}</p>
              <button onClick={() => link.mutate()} disabled={link.isPending} className={`${primary} mt-3`}>
                Link WhatsApp number
              </button>
            </div>
          )}
          <p className="mt-3 text-xs text-neutral-500">Give this number a clear WhatsApp profile name (for example “FAFC Assistant”): people find it in the @ list by that name. Then add it to your groups and choose them on the Groups tab.</p>
        </section>

        <section className={`${card} space-y-4`}>
          <h2 className="text-sm font-semibold text-neutral-900">Bot settings</h2>
          <Toggle on={shown.enabled} onChange={(v) => edit({ enabled: v })} label="Bot is on" hint="Off means it stays silent everywhere: no answers, no reminders, no birthday wishes. Each group has its own settings on the Groups tab." />
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-neutral-600">Church name (used on posters and in replies)</span>
            <input value={shown.churchName} onChange={(e) => edit({ churchName: e.target.value })} maxLength={80} className={input} placeholder="Faith Alive Family Church" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-neutral-600">What else should it know? (every group)</span>
            <textarea
              value={shown.about}
              onChange={(e) => edit({ about: e.target.value })}
              maxLength={6000}
              rows={8}
              className={input}
              placeholder={"Sunday service: 9am at 12 Grace Road, Ikeja.\nMidweek service: Wednesday 6pm.\nChurch office: 0800 000 0000, open Mon–Fri 9–4.\nDress code: smart casual."}
            />
            <span className="mt-1 block text-xs text-neutral-500">It answers only from this, your services, events and recent announcements (plus anything you add for a group), and says so when it doesn’t know. It never makes up times or numbers.</span>
          </label>
        </section>
      </div>
      <TryIt groups={shown.groups} />
    </div>
  );
}

// Asks the bot something as a member would, without posting or saving anything.
function TryIt({ groups }: { groups: BotGroup[] }) {
  const [text, setText] = useState("");
  const [groupId, setGroupId] = useState("");
  const [asked, setAsked] = useState("");
  const [answer, setAnswer] = useState<BotAnswer | null>(null);
  const ask = useMutation({
    mutationFn: (t: string) => askBot(t, groupId || undefined),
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
    <section className={`${card} h-fit`}>
      <h2 className="text-sm font-semibold text-neutral-900">Try it</h2>
      <p className="mt-1 text-xs text-neutral-500">See what it would say. Nothing is sent to WhatsApp or saved. Pick a group to hear it as that group would.</p>
      {groups.length > 0 && (
        <select value={groupId} onChange={(e) => setGroupId(e.target.value)} className={`${input} mt-3`} aria-label="As which group">
          <option value="">No particular group</option>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name || g.id}
            </option>
          ))}
        </select>
      )}
      <div className="mt-3 flex gap-2">
        <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && go()} maxLength={500} className={input} placeholder="When is the next service? · I’ll be attending the retreat · my birthday is 12 March" />
        <button onClick={go} disabled={!text.trim() || ask.isPending} className={primary} aria-label="Ask">
          {ask.isPending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
        </button>
      </div>
      <div className="mt-3">
        <ErrorNote>{ask.error?.message}</ErrorNote>
      </div>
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

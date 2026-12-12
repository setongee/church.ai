"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Loader2, MessageCircle, Send } from "lucide-react";
import { askBot, type BotAnswer, type BotGroup } from "@/lib/churchBot";
import { whatsappConnect, type WhatsappStatus } from "@/lib/whatsapp";
import { card, ErrorNote, input, primary, Toggle, type SettingsCtx } from "./ui";

// Names from Scripture for people who carried news, taught and helped: a click fills the box.
const NAMES: { name: string; ref: string; why: string }[] = [
  { name: "Phoebe", ref: "Romans 16:1-2", why: "A servant of the church and “a helper of many”, trusted to carry Paul’s letter to Rome." },
  { name: "Tychicus", ref: "Ephesians 6:21-22", why: "Sent to the churches to “make known to you all things”." },
  { name: "Gabriel", ref: "Luke 1:19", why: "“Sent to speak unto thee, and to shew thee these glad tidings.”" },
  { name: "Apollos", ref: "Acts 18:24", why: "“Mighty in the Scriptures”: eloquent, and a help to many believers." },
  { name: "Luke", ref: "Luke 1:3-4", why: "Wrote an “orderly account” so that you may “know the certainty”." },
  { name: "Philip", ref: "Acts 8:30-35", why: "Stopped to explain the Scriptures to someone who asked." },
];

export function SetupTab({ ctx, wa }: { ctx: SettingsCtx; wa?: WhatsappStatus }) {
  const { shown, edit, connected, syncName, setSyncName } = ctx;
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

        <section className={`${card} space-y-3`}>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
            <BookOpen size={16} className="text-orange-600" /> The assistant’s name
          </h2>
          <input value={shown.botName} onChange={(e) => edit({ botName: e.target.value })} maxLength={40} className={input} placeholder="e.g. Phoebe" aria-label="Assistant name" />
          <p className="text-xs text-neutral-500">It uses this name when it talks about itself, and answers when people use it. Change it any time. Some ideas from Scripture, people who carried news, taught and helped:</p>
          <div className="flex flex-wrap gap-2">
            {NAMES.map((n) => (
              <button key={n.name} type="button" onClick={() => edit({ botName: n.name })} title={`${n.ref}: ${n.why}`} className={`rounded-full border px-3 py-1 text-sm ${shown.botName === n.name ? "border-orange-500 bg-orange-50 text-orange-700" : "border-neutral-200 text-neutral-700 hover:border-orange-300"}`}>
                {n.name} <span className="text-xs text-neutral-400">{n.ref}</span>
              </button>
            ))}
          </div>
          {NAMES.find((n) => n.name === shown.botName) && <p className="text-xs italic text-neutral-500">{NAMES.find((n) => n.name === shown.botName)?.why}</p>}
          <Toggle on={syncName} onChange={setSyncName} label="Also set it as the WhatsApp profile name" hint="Changes the name people see on the church number and find in the @ list, when you save. Needs the number to be linked." disabled={!connected} />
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
  const [as, setAs] = useState<"member" | "pastor" | "admin">("member");
  const [answer, setAnswer] = useState<BotAnswer | null>(null);
  const ask = useMutation({
    mutationFn: (t: string) => askBot(t, groupId || undefined, undefined, as),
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
      <p className="mt-1 text-xs text-neutral-500">See what it would say. Nothing is sent to WhatsApp or saved. Pick a group to hear it as that group would, and who is asking: the pastor and the admin can give it instructions.</p>
      <div className="mt-3 flex overflow-hidden rounded-lg border border-neutral-200 text-xs font-semibold" role="group" aria-label="Ask as">
        {(["member", "pastor", "admin"] as const).map((r) => (
          <button key={r} type="button" onClick={() => setAs(r)} className={`flex-1 px-3 py-1.5 ${as === r ? "bg-orange-600 text-[#ffffff]" : "bg-white text-neutral-600 hover:bg-neutral-50"}`}>
            As {r === "member" ? "a member" : `the ${r}`}
          </button>
        ))}
      </div>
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

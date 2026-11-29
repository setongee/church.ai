"use client";

import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Paperclip, Repeat, Send, Trash2, X } from "lucide-react";
import { getBotMessages, getGroupMembers, pushBotMessage, removeBotMessage, type BotMessage } from "@/lib/churchBot";
import { whatsappGroups } from "@/lib/whatsapp";
import { card, ErrorNote, iconBtn, input, noPersist, primary, showNumber, type SettingsCtx } from "./ui";

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
const size = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); // value for <input type="datetime-local">
const STATUS: Record<BotMessage["status"], { label: string; cls: string }> = {
  scheduled: { label: "Scheduled", cls: "bg-violet-100 text-violet-700" },
  sending: { label: "Sending", cls: "bg-amber-100 text-amber-700" },
  sent: { label: "Sent", cls: "bg-green-100 text-green-700" },
  failed: { label: "Failed", cls: "bg-red-100 text-red-700" },
};

export function MessagesTab({ ctx }: { ctx: SettingsCtx }) {
  const { shown, connected } = ctx;
  const qc = useQueryClient();
  const waGroups = useQuery({ queryKey: ["bot", "groups"], queryFn: whatsappGroups, enabled: connected, meta: noPersist });
  const options = [...new Map([...shown.groups.map((g) => [g.id, g.name || g.id] as const), ...(waGroups.data ?? []).map((g) => [g.id, g.name] as const)]).entries()].sort((a, b) => a[1].localeCompare(b[1]));

  const [groupId, setGroupId] = useState("");
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [target, setTarget] = useState<"none" | "all" | "numbers">("none");
  const [picked, setPicked] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [mode, setMode] = useState<"now" | "later">("now");
  const [at, setAt] = useState("");
  const [weekly, setWeekly] = useState(false);
  const [note, setNote] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const members = useQuery({ queryKey: ["bot", "group-members", groupId], queryFn: () => getGroupMembers(groupId), enabled: connected && !!groupId && target === "numbers", meta: noPersist });
  const list = (members.data?.members ?? []).filter((m) => !q.trim() || `${m.name} ${m.phone}`.toLowerCase().includes(q.trim().toLowerCase()));
  const messages = useQuery({
    queryKey: ["bot", "messages"],
    queryFn: getBotMessages,
    meta: noPersist,
    refetchInterval: (query) => (query.state.data?.some((m) => m.status === "scheduled" || m.status === "sending") ? 15000 : false),
  });

  const send = useMutation({
    mutationFn: () => pushBotMessage({ groupId, groupName: options.find(([id]) => id === groupId)?.[1] ?? "", text, target, numbers: picked, files, sendAt: mode === "later" ? new Date(at).toISOString() : undefined, repeat: mode === "later" && weekly ? "weekly" : "none" }),
    onSuccess: (m) => {
      setNote(m.status === "scheduled" ? `Scheduled for ${when(m.sendAt)}${m.repeat === "weekly" ? ", and every week after" : ""}.` : `Sent to ${m.groupName || "the group"}.`);
      setText("");
      setFiles([]);
      setPicked([]);
      if (fileRef.current) fileRef.current.value = "";
      void qc.invalidateQueries({ queryKey: ["bot", "messages"] });
    },
    onError: () => setNote(""),
  });
  const del = useMutation({ mutationFn: removeBotMessage, onSuccess: () => qc.invalidateQueries({ queryKey: ["bot", "messages"] }) });

  const ready = !!groupId && (!!text.trim() || files.length > 0) && (target !== "numbers" || picked.length > 0) && (mode === "now" || !!at);
  const addFiles = (incoming: FileList | null) => incoming && setFiles((cur) => [...cur, ...Array.from(incoming)].slice(0, 6));

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,32rem)_minmax(0,1fr)]">
      <section className={`${card} h-fit space-y-4`}>
        <div>
          <h2 className="text-sm font-semibold text-neutral-900">Send a message to a group</h2>
          <p className="mt-1 text-xs text-neutral-500">It goes out from the church number. Tag everyone, or only the people you pick. Send now, or choose a time.</p>
        </div>
        {!connected && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">WhatsApp isn’t linked. Link the number on the Setup tab to send. You can still schedule, and it goes out once the number is linked.</p>}
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-neutral-600">Group</span>
          <select value={groupId} onChange={(e) => (setGroupId(e.target.value), setPicked([]))} className={input}>
            <option value="">Choose a group…</option>
            {options.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-neutral-600">Message</span>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} maxLength={4000} className={input} placeholder="Good morning family! Service starts at 8am today…" />
        </label>
        <div>
          <input ref={fileRef} type="file" multiple hidden onChange={(e) => addFiles(e.target.files)} />
          <button type="button" onClick={() => fileRef.current?.click()} disabled={files.length >= 6} className="inline-flex items-center gap-2 text-sm font-medium text-neutral-700 hover:text-neutral-900 disabled:opacity-50">
            <Paperclip size={15} /> Attach pictures, videos, audio or files
          </button>
          {files.length > 0 && (
            <div className="mt-2 space-y-1">
              {files.map((f, i) => (
                <p key={`${f.name}-${i}`} className="flex items-center gap-2 rounded-lg bg-neutral-50 px-3 py-1.5 text-sm">
                  <span className="min-w-0 flex-1 truncate">{f.name}</span>
                  <span className="text-xs text-neutral-400">{size(f.size)}</span>
                  <button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))} aria-label={`Remove ${f.name}`} className="text-neutral-400 hover:text-red-600">
                    <X size={14} />
                  </button>
                </p>
              ))}
              <p className="text-xs text-neutral-400">Your message is the caption of the first file.</p>
            </div>
          )}
        </div>

        <div>
          <span className="mb-1.5 block text-xs font-medium text-neutral-600">Tag</span>
          <div className="grid grid-cols-3 gap-2">
            {([["none", "Nobody"], ["all", "Everyone"], ["numbers", "Pick people"]] as const).map(([v, label]) => (
              <button key={v} type="button" onClick={() => setTarget(v)} className={`rounded-xl border px-3 py-2 text-sm font-medium ${target === v ? "border-orange-500 bg-orange-50 text-orange-700" : "border-neutral-200 text-neutral-600 hover:bg-neutral-50"}`}>
                {label}
              </button>
            ))}
          </div>
          {target === "all" && <p className="mt-1.5 text-xs text-neutral-500">Everyone in the group is notified. Their @ names aren’t listed in the message.</p>}
          {target === "numbers" && (
            <div className="mt-2">
              {!groupId ? (
                <p className="text-xs text-neutral-500">Choose a group to see its members.</p>
              ) : !connected ? (
                <p className="text-xs text-neutral-500">Link the number to list the group’s members.</p>
              ) : members.isPending ? (
                <p className="flex items-center gap-2 text-sm text-neutral-500">
                  <Loader2 size={14} className="animate-spin" /> Loading members…
                </p>
              ) : members.error ? (
                <ErrorNote>{members.error.message}</ErrorNote>
              ) : (
                <>
                  <input value={q} onChange={(e) => setQ(e.target.value)} className={`${input} mb-2`} placeholder="Search a number or name" />
                  <div className="max-h-52 space-y-0.5 overflow-y-auto rounded-xl border border-neutral-200 p-1.5">
                    {list.length === 0 && <p className="px-2 py-1 text-sm text-neutral-500">Nobody matches.</p>}
                    {list.map((m) => (
                      <label key={m.phone} className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-neutral-50">
                        <input type="checkbox" checked={picked.includes(m.phone)} onChange={() => setPicked(picked.includes(m.phone) ? picked.filter((p) => p !== m.phone) : [...picked, m.phone])} className="h-4 w-4 accent-orange-600" />
                        <span className="min-w-0 flex-1 truncate">{m.name || showNumber(m.phone)}</span>
                        {m.name && <span className="text-xs text-neutral-500">{showNumber(m.phone)}</span>}
                      </label>
                    ))}
                  </div>
                  <p className="mt-1 text-xs text-neutral-500">
                    {picked.length} picked{members.data.hidden ? ` · ${members.data.hidden} members have a hidden number and can only be tagged with “Everyone”` : ""}.
                  </p>
                </>
              )}
            </div>
          )}
        </div>

        <div>
          <span className="mb-1.5 block text-xs font-medium text-neutral-600">When</span>
          <div className="grid grid-cols-2 gap-2">
            {([["now", "Send now"], ["later", "Schedule"]] as const).map(([v, label]) => (
              <button key={v} type="button" onClick={() => (setMode(v), v === "later" && !at && setAt(localInput(new Date(Date.now() + 3600000))))} className={`rounded-xl border px-3 py-2 text-sm font-medium ${mode === v ? "border-orange-500 bg-orange-50 text-orange-700" : "border-neutral-200 text-neutral-600 hover:bg-neutral-50"}`}>
                {label}
              </button>
            ))}
          </div>
          {mode === "later" && (
            <div className="mt-2 space-y-2">
              <input type="datetime-local" value={at} min={localInput(new Date())} onChange={(e) => setAt(e.target.value)} className={input} aria-label="Send at" />
              <label className="flex cursor-pointer items-center gap-2 text-sm text-neutral-700">
                <input type="checkbox" checked={weekly} onChange={(e) => setWeekly(e.target.checked)} className="h-4 w-4 accent-orange-600" /> Repeat every week at this time
              </label>
            </div>
          )}
        </div>

        <button
          onClick={() => ready && !send.isPending && (setNote(""), send.mutate())}
          disabled={!ready || send.isPending || (mode === "now" && !connected)}
          className={primary}
        >
          {send.isPending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} {send.isPending ? "Sending…" : mode === "later" ? "Schedule message" : "Send now"}
        </button>
        {note && <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">{note}</p>}
        <ErrorNote>{send.error?.message}</ErrorNote>
      </section>

      <section className={`${card} h-fit`}>
        <h2 className="text-sm font-semibold text-neutral-900">Scheduled and sent</h2>
        <div className="mt-3 space-y-2">
          {messages.error ? <p className="text-sm text-red-700">{messages.error.message}</p> : !messages.data ? <Loader2 size={15} className="animate-spin text-neutral-400" /> : messages.data.length === 0 ? <p className="text-sm text-neutral-500">Nothing yet.</p> : null}
          {messages.data?.map((m) => (
            <div key={m.id} className="flex items-start gap-3 rounded-xl border border-neutral-200 p-3">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-neutral-900">
                  <span className="truncate">{m.groupName || "Group"}</span>
                  <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${STATUS[m.status].cls}`}>{STATUS[m.status].label}</span>
                  {m.repeat === "weekly" && (
                    <span className="inline-flex items-center gap-1 rounded bg-orange-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-orange-700">
                      <Repeat size={10} /> weekly
                    </span>
                  )}
                </p>
                {m.text && <p className="mt-0.5 line-clamp-2 whitespace-pre-line text-sm text-neutral-700">{m.text}</p>}
                <p className="mt-0.5 text-xs text-neutral-500">
                  {[m.status === "scheduled" ? `Goes out ${when(m.sendAt)}` : m.sentAt ? when(m.sentAt) : when(m.sendAt), m.files.length ? `${m.files.length} file${m.files.length === 1 ? "" : "s"}` : "", m.target === "all" ? "tags everyone" : m.target === "numbers" ? `tags ${m.numbers.length}` : ""].filter(Boolean).join(" · ")}
                </p>
                {m.error && <p className="mt-1 text-xs text-red-700">{m.error}</p>}
              </div>
              {m.status !== "sending" && (
                <button onClick={() => window.confirm(m.status === "scheduled" ? "Cancel this scheduled message?" : "Remove this from the list?") && del.mutate(m.id)} aria-label={m.status === "scheduled" ? "Cancel message" : "Remove message"} className={iconBtn}>
                  <Trash2 size={15} />
                </button>
              )}
            </div>
          ))}
        </div>
        <ErrorNote>{del.error?.message}</ErrorNote>
      </section>
    </div>
  );
}

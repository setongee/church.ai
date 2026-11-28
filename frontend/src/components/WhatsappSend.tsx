"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, MessageCircle } from "lucide-react";
import { whatsappConnect, whatsappGroups, whatsappSend, whatsappStatus, type WhatsappGroup, type WhatsappStatus } from "@/lib/whatsapp";

const GROUP_KEY = "whatsapp-group";

// Sends a prepared post (picture/video + caption) to a WhatsApp group through the linked number.
export default function WhatsappSend({ uploadId, caption }: { uploadId: string; caption: string }) {
  const [st, setSt] = useState<WhatsappStatus | null>(null);
  const [groups, setGroups] = useState<WhatsappGroup[]>([]);
  const [groupId, setGroupId] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  const refresh = useCallback(() => whatsappStatus().then(setSt).catch(() => {}), []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  // While a link is being set up, keep checking so the QR appears and then disappears once scanned.
  useEffect(() => {
    if (!st || st.status === "connected" || st.status === "disconnected") return;
    const t = setInterval(() => void refresh(), 2000);
    return () => clearInterval(t);
  }, [st, refresh]);
  useEffect(() => {
    if (st?.status !== "connected") return;
    whatsappGroups()
      .then((g) => {
        setGroups(g);
        const saved = (() => {
          try {
            return localStorage.getItem(GROUP_KEY) ?? "";
          } catch {
            return "";
          }
        })();
        setGroupId((cur) => cur || (g.some((x) => x.id === saved) ? saved : ""));
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Couldn’t load groups"));
  }, [st?.status]);

  async function link() {
    setError("");
    try {
      setSt(await whatsappConnect());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn’t start linking");
    }
  }
  async function send() {
    setBusy(true);
    setError("");
    setSent(false);
    try {
      await whatsappSend({ groupId, uploadId, text: caption });
      try {
        localStorage.setItem(GROUP_KEY, groupId);
      } catch {}
      setSent(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn’t send it");
    }
    setBusy(false);
  }

  return (
    <div className="rounded-2xl bg-white p-5 sm:p-6">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
        <MessageCircle size={16} className="text-green-600" /> Send to WhatsApp
      </h2>

      {!st ? null : st.status === "connected" ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <select value={groupId} onChange={(e) => setGroupId(e.target.value)} className="min-w-0 flex-1 rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-neutral-900">
            <option value="">Choose a group…</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} ({g.size})
              </option>
            ))}
          </select>
          <button onClick={send} disabled={!groupId || busy} className="inline-flex items-center gap-2 rounded-xl bg-green-600 px-5 py-2.5 text-sm font-semibold text-[#ffffff] hover:bg-green-700 disabled:opacity-50">
            {busy ? <Loader2 size={15} className="animate-spin" /> : sent ? <Check size={15} /> : <MessageCircle size={15} />} {busy ? "Sending…" : sent ? "Sent" : "Send"}
          </button>
          <p className="w-full text-xs text-neutral-500">Sending as +{st.number}. The picture or video goes with the caption above.</p>
        </div>
      ) : st.status === "qr" && st.qr ? (
        <div className="mt-3 flex flex-wrap items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={st.qr} alt="WhatsApp link code" width={200} height={200} className="rounded-lg border border-neutral-200" />
          <p className="max-w-xs text-sm text-neutral-600">On the phone with the dedicated number: WhatsApp → Settings → Linked devices → Link a device, then scan this code.</p>
        </div>
      ) : st.status === "connecting" ? (
        <p className="mt-3 flex items-center gap-2 text-sm text-neutral-600">
          <Loader2 size={14} className="animate-spin" /> Connecting…
        </p>
      ) : (
        <div className="mt-3">
          <p className="text-sm text-neutral-600">{st.error || "Link the church’s WhatsApp number once, then post to a group from here."}</p>
          <button onClick={link} className="mt-3 inline-flex items-center gap-2 rounded-xl bg-green-600 px-4 py-2.5 text-sm font-semibold text-[#ffffff] hover:bg-green-700">
            Link WhatsApp number
          </button>
        </div>
      )}
      {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}

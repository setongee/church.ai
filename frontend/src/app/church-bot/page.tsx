"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Check, Loader2 } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { getBotSettings, saveBotSettings, type BotGroup, type BotSettings } from "@/lib/churchBot";
import { whatsappStatus } from "@/lib/whatsapp";
import { BirthdaysTab } from "./BirthdaysTab";
import { EventsTab } from "./EventsTab";
import { GroupsTab } from "./GroupsTab";
import { InvitesTab } from "./InvitesTab";
import { MessagesTab } from "./MessagesTab";
import { SetupTab } from "./SetupTab";
import { TeamTab } from "./TeamTab";
import { ErrorNote, noPersist, primary, type SettingsCtx } from "./ui";

const TABS = [
  { id: "setup", label: "Setup" },
  { id: "groups", label: "Groups" },
  { id: "team", label: "People & topics" },
  { id: "events", label: "Services & events" },
  { id: "messages", label: "Messages" },
  { id: "invites", label: "Invites by SMS" },
  { id: "birthdays", label: "Birthdays" },
] as const;
type TabId = (typeof TABS)[number]["id"];
// Tabs whose fields are part of the bot's settings and are saved together.
const SETTINGS_TABS: TabId[] = ["setup", "groups", "team", "invites"];

export default function ChurchBotPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useState<TabId>("setup");
  const settings = useQuery({ queryKey: ["bot", "settings"], queryFn: getBotSettings, meta: noPersist });
  const wa = useQuery({
    queryKey: ["bot", "wa"],
    queryFn: whatsappStatus,
    meta: noPersist,
    refetchInterval: (q) => (q.state.data && (q.state.data.status === "connecting" || q.state.data.status === "qr") ? 2000 : false),
  });
  const connected = wa.data?.status === "connected";

  // Edits are kept here until saved; until then the page shows what is saved.
  const [form, setForm] = useState<BotSettings | null>(null);
  const [syncName, setSyncName] = useState(false);
  const [warning, setWarning] = useState("");
  const shown = form ?? settings.data ?? null;
  const dirty = form !== null;
  const save = useMutation({
    mutationFn: (s: BotSettings) => saveBotSettings({ ...s, syncProfileName: syncName }),
    onSuccess: (s) => {
      setWarning(s.warning ?? "");
      qc.setQueryData(["bot", "settings"], { ...s, warning: undefined });
      setForm(null);
      setSyncName(false);
    },
  });

  if (!user) return null;
  const ctx: SettingsCtx | null = shown
    ? {
        shown,
        connected,
        syncName,
        setSyncName,
        edit: (patch) => setForm({ ...shown, ...patch }),
        editGroup: (id: string, patch: Partial<BotGroup>) => setForm({ ...shown, groups: shown.groups.map((g) => (g.id === id ? { ...g, ...patch } : g)) }),
      }
    : null;

  return (
    <main className="mx-auto w-full max-w-8xl px-4 py-8 sm:px-6 sm:py-10 lg:px-20">
      <div className="mb-6">
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-neutral-900">
          <Bot size={22} className="text-orange-600" /> Church bot
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-neutral-500">
          An admin assistant on the church’s WhatsApp number. Tag it in a group and it answers about services and events, understands voice notes and photos, makes “I’ll be attending” posters and remembers birthdays. It knows who your pastors and admin are, follows instructions from them, and brings the right person in when it can’t answer. It also posts reminders by itself, texts invitations, and pushes your messages to groups. It only speaks when tagged or replied to.
        </p>
      </div>

      <div role="tablist" className="mb-6 flex gap-1 overflow-x-auto border-b border-neutral-200">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={`-mb-px shrink-0 border-b-2 px-4 py-2.5 text-sm font-medium ${tab === t.id ? "border-orange-600 text-orange-700" : "border-transparent text-neutral-500 hover:text-neutral-800"}`}>
            {t.label}
          </button>
        ))}
      </div>

      {!ctx ? (
        <p className="flex items-center gap-2 text-sm text-neutral-500">
          <Loader2 size={14} className="animate-spin" /> {settings.error ? settings.error.message : "Loading…"}
        </p>
      ) : (
        <>
          {tab === "setup" && <SetupTab ctx={ctx} wa={wa.data} />}
          {tab === "groups" && <GroupsTab ctx={ctx} />}
          {tab === "team" && <TeamTab ctx={ctx} />}
          {tab === "events" && <EventsTab groups={ctx.shown.groups} />}
          {tab === "messages" && <MessagesTab ctx={ctx} />}
          {tab === "invites" && <InvitesTab ctx={ctx} />}
          {tab === "birthdays" && <BirthdaysTab />}

          {SETTINGS_TABS.includes(tab) && (
            <div className="sticky bottom-0 -mx-4 mt-6 flex flex-wrap items-center gap-3 border-t border-neutral-200 bg-white/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
              <button onClick={() => form && save.mutate(form)} disabled={!dirty || save.isPending} className={primary}>
                {save.isPending ? <Loader2 size={15} className="animate-spin" /> : !dirty && save.isSuccess ? <Check size={15} /> : null} {save.isPending ? "Saving…" : dirty ? "Save changes" : "Saved"}
              </button>
              {dirty && (
                <button onClick={() => setForm(null)} className="text-sm font-medium text-neutral-500 hover:text-neutral-800">
                  Discard
                </button>
              )}
              <ErrorNote>{save.error?.message}</ErrorNote>
              {warning && !dirty && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{warning}</p>}
            </div>
          )}
        </>
      )}
    </main>
  );
}

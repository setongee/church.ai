"use client";

import { useMemo, useRef, useState } from "react";
import { CheckCircle2, FileUp, Loader2, Search } from "lucide-react";
import { easyWorshipImport, easyWorshipPreview, type EwCounts, type EwSong } from "@/lib/present";
import { btnGhost, btnPrimary, inputCls, Modal } from "./ui";

const STATUS_NOTE: Record<EwSong["status"], string> = { new: "", exists: "Already in your library", same: "Repeated in this file", empty: "No lyrics" };

// "Import from EasyWorship": choose its two song files, look through what is in them, tick what to add.
export function EasyWorshipImport({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<{ songs: File | null; words: File | null }>({ songs: null, words: null });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [found, setFound] = useState<{ counts: EwCounts; items: EwSong[] } | null>(null);
  const [left, setLeft] = useState<Set<number>>(new Set()); // songs unticked
  const [q, setQ] = useState("");
  const [done, setDone] = useState<{ added: number } | null>(null);

  function choose(list: FileList | null) {
    setError("");
    setFound(null);
    const all = [...(list ?? [])];
    const songs = all.find((f) => /^songs\.db$/i.test(f.name)) ?? null;
    const words = all.find((f) => /^songwords\.db$/i.test(f.name)) ?? null;
    setFiles({ songs, words });
    if (all.length && (!songs || !words)) setError("Choose both files together: Songs.db and SongWords.db (hold Ctrl or ⌘ to pick two).");
  }

  async function read() {
    if (!files.songs || !files.words) return;
    setBusy(true);
    setError("");
    try {
      const r = await easyWorshipPreview(files.songs, files.words);
      setFound(r);
      setLeft(new Set());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn’t read those files");
    } finally {
      setBusy(false);
    }
  }

  const fresh = useMemo(() => found?.items.filter((i) => i.status === "new") ?? [], [found]);
  const shown = useMemo(() => (found?.items ?? []).filter((i) => !q.trim() || `${i.title} ${i.author}`.toLowerCase().includes(q.trim().toLowerCase())), [found, q]);
  const chosen = fresh.filter((i) => !left.has(i.ewId)).length;

  async function add() {
    if (!files.songs || !files.words) return;
    setBusy(true);
    setError("");
    try {
      const r = await easyWorshipImport(files.songs, files.words, [...left]);
      setDone({ added: r.added });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The import failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Import from EasyWorship" guard onClose={onClose} wide>
      <div className="space-y-4">
        {done ? (
          <div className="flex items-start gap-3 rounded-xl bg-green-50 px-4 py-3 text-sm text-green-800">
            <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
            <p>
              <b>{done.added.toLocaleString()} songs added</b> to your library{left.size ? `; ${left.size} left out` : ""}. They are on the Songs list now, and reach other devices the next time they sync.
            </p>
          </div>
        ) : (
          <>
            <p className="text-sm text-neutral-600">
              EasyWorship keeps its songs in two files. On the computer that has EasyWorship, open <span className="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-xs">C:\Users\Public\Documents\Softouch\Easyworship\Default\v6.1\Databases\Data</span> and choose <b>Songs.db</b> and <b>SongWords.db</b> together. They are only read: EasyWorship keeps working as before.
            </p>
            <input ref={input} type="file" accept=".db" multiple hidden onChange={(e) => choose(e.target.files)} />
            <div className="flex flex-wrap items-center gap-3">
              <button onClick={() => input.current?.click()} className={btnGhost}>
                <FileUp size={16} /> Choose the two files
              </button>
              <span className="text-sm text-neutral-500">
                {files.songs ? "Songs.db ✓" : "Songs.db"} · {files.words ? "SongWords.db ✓" : "SongWords.db"}
              </span>
              <button onClick={read} disabled={busy || !files.songs || !files.words} className={btnPrimary}>
                {busy && !found && <Loader2 size={16} className="animate-spin" />}
                {found ? "Read again" : "Read the songs"}
              </button>
            </div>
          </>
        )}

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        {found && !done && (
          <>
            <p className="text-sm text-neutral-700">
              <b>{found.counts.total.toLocaleString()}</b> songs in the files: <b className="text-green-700">{found.counts.new.toLocaleString()} new</b>
              {found.counts.exists ? `, ${found.counts.exists} already in your library` : ""}
              {found.counts.same ? `, ${found.counts.same} repeated` : ""}
              {found.counts.empty ? `, ${found.counts.empty} with no lyrics` : ""}. Songs with the same name as one you have are never doubled.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative min-w-52 flex-1">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search these songs" className={`${inputCls} pl-9`} />
              </div>
              <button onClick={() => setLeft(new Set())} className="text-sm font-semibold text-orange-600 hover:underline">
                Select all new
              </button>
              <button onClick={() => setLeft(new Set(fresh.map((i) => i.ewId)))} className="text-sm font-medium text-neutral-500 hover:text-neutral-800">
                Select none
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto rounded-xl border border-neutral-200">
              {shown.length === 0 && <p className="px-3 py-3 text-sm text-neutral-500">No song matches.</p>}
              {shown.slice(0, 400).map((i) => (
                <label key={i.ewId} className={`flex items-start gap-3 border-b border-neutral-100 px-3 py-2 last:border-0 ${i.status === "new" ? "cursor-pointer hover:bg-neutral-50" : "opacity-55"}`}>
                  <input
                    type="checkbox"
                    disabled={i.status !== "new"}
                    checked={i.status === "new" && !left.has(i.ewId)}
                    onChange={() => setLeft((s) => (s.has(i.ewId) ? new Set([...s].filter((x) => x !== i.ewId)) : new Set(s).add(i.ewId)))}
                    className="mt-1 h-4 w-4 accent-orange-600"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-neutral-900">
                      {i.title}
                      {i.author ? <span className="font-normal text-neutral-500"> · {i.author}</span> : null}
                    </span>
                    <span className="block truncate text-xs text-neutral-500">{STATUS_NOTE[i.status] || i.preview}</span>
                  </span>
                  {i.status === "new" && <span className="shrink-0 text-xs text-neutral-400">{i.slides} slide{i.slides === 1 ? "" : "s"}</span>}
                </label>
              ))}
              {shown.length > 400 && <p className="px-3 py-2 text-xs text-neutral-400">Showing the first 400 matches. Search to narrow it down.</p>}
            </div>
          </>
        )}

        <div className="flex justify-end gap-2">
          <button onClick={onClose} className={btnGhost}>
            {done ? "Close" : "Cancel"}
          </button>
          {found && !done && (
            <button onClick={add} disabled={busy || chosen === 0} className={btnPrimary}>
              {busy && <Loader2 size={16} className="animate-spin" />}
              {busy ? "Adding…" : `Add ${chosen.toLocaleString()} song${chosen === 1 ? "" : "s"}`}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}

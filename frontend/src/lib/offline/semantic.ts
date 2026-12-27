"use client";

// "Search by meaning" that runs on this device, so it works with no internet.
//
// A small search model (all-MiniLM-L6-v2) and a "meaning" for every verse of the Bible are downloaded once from this site (about 50 MB,
// built by backend/scripts/build-semantic-index.mjs into public/semantic/) and kept in the browser's own storage. After that a typed
// phrase is turned into its meaning on this device and compared with every verse in a few milliseconds: "woman with the issue of blood"
// finds Mark 5:25 without the words matching. It runs in a web worker (public/semantic/worker.js) so typing never stops.
//
// Nothing downloads on its own from a search: the person chooses to (Present > Bibles, or the prompt in search results), or it comes
// with the offline copy (see syncAll in offline.ts).
import { useEffect, useSyncExternalStore } from "react";
import type { Passage, ScriptureSuggestion } from "../present";

const BOOT_CACHE = "fafc-boot-semantic"; // the worker's own two small scripts, kept so even the worker starts offline
const VERSION_CACHE = /^fafc-semantic-[0-9a-f]{10}$/;
const BASE = "/semantic/";

export type SemanticState = "unsupported" | "checking" | "none" | "downloading" | "ready" | "error";
export interface SemanticStatus {
  state: SemanticState;
  done: number;
  total: number;
  error: string;
}
let status: SemanticStatus = { state: "checking", done: 0, total: 0, error: "" };
const listeners = new Set<() => void>();
const setStatus = (p: Partial<SemanticStatus>) => {
  status = { ...status, ...p };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

const supported = () => typeof window !== "undefined" && typeof Worker !== "undefined" && typeof caches !== "undefined" && typeof WebAssembly !== "undefined";

// ---- the worker ------------------------------------------------------------------------------------

interface Pending {
  res: (v: unknown) => void;
  rej: (e: Error) => void;
  onProgress?: (done: number, total: number) => void;
}
let worker: Worker | null = null;
let starting: Promise<Worker> | null = null;
let nextId = 0;
const pending = new Map<number, Pending>();

// The worker's code: the site's copy when it can be reached (so an update replaces it), else the one kept on this device.
async function bootCode(): Promise<string> {
  const cache = await caches.open(BOOT_CACHE);
  const text = async (name: string) => {
    const url = new URL(`${BASE}${name}`, location.origin).href;
    try {
      const res = await fetch(url, { cache: "no-cache", signal: AbortSignal.timeout(4000) });
      if (res.ok) {
        await cache.put(url, res.clone());
        return res.text();
      }
    } catch {
      // offline
    }
    const hit = await cache.match(url);
    if (!hit) throw new Error("The search model isn’t on this device yet.");
    return hit.text();
  };
  const [tokenizer, main] = await Promise.all([text("tokenizer.js"), text("worker.js")]);
  // one self-contained script: the tokenizer without its `export`s, then the worker without its import
  return `${tokenizer.replace(/\bexport\s+/g, "")}\n${main.replace(/^import .*$/m, "")}`;
}

function failAll(message: string) {
  for (const p of pending.values()) p.rej(new Error(message));
  pending.clear();
  worker = null;
}

function getWorker(): Promise<Worker> {
  if (worker) return Promise.resolve(worker);
  starting ??= (async () => {
    const url = URL.createObjectURL(new Blob([await bootCode()], { type: "text/javascript" }));
    const w = new Worker(url, { type: "module" });
    w.onmessage = (e: MessageEvent) => {
      const d = e.data as { id: number; ok?: boolean; result?: unknown; error?: string; progress?: { done: number; total: number } };
      const p = pending.get(d.id);
      if (!p) return;
      if (d.progress) return p.onProgress?.(d.progress.done, d.progress.total);
      pending.delete(d.id);
      if (d.ok) p.res(d.result);
      else p.rej(new Error(d.error || "Search failed"));
    };
    w.onerror = () => failAll("The search model stopped. Try again.");
    worker = w;
    return w;
  })().finally(() => {
    starting = null;
  });
  return starting;
}

async function call<T>(msg: Record<string, unknown>, onProgress?: Pending["onProgress"]): Promise<T> {
  const w = await getWorker();
  return new Promise<T>((res, rej) => {
    const id = ++nextId;
    pending.set(id, { res: res as (v: unknown) => void, rej, onProgress });
    w.postMessage({ id, ...msg });
  });
}

// ---- what the page can do ----------------------------------------------------------------------------

// Asks whether the model is already saved on this device.
export async function refreshSemanticStatus(): Promise<void> {
  if (!supported()) return setStatus({ state: "unsupported" });
  if (status.state === "downloading") return;
  try {
    const s = await call<{ available: boolean; saved: boolean; totalBytes: number }>({ cmd: "status" });
    setStatus({ state: s.saved ? "ready" : "none", total: s.totalBytes, error: "" });
  } catch {
    // never saved and the site can't be reached: nothing to offer right now
    setStatus({ state: "none", error: "" });
  }
}

let downloading: Promise<void> | null = null;
export function downloadSemantic(): Promise<void> {
  if (!supported()) return Promise.resolve();
  if (downloading) return downloading;
  setStatus({ state: "downloading", done: 0, error: "" });
  downloading = call<unknown>({ cmd: "load" }, (done, total) => setStatus({ done, total }))
    .then(() => setStatus({ state: "ready", error: "" }))
    .catch((e) => setStatus({ state: "error", error: e instanceof Error ? e.message : "Couldn’t download the search model" }))
    .finally(() => {
      downloading = null;
    });
  return downloading;
}

export async function removeSemantic(): Promise<void> {
  worker?.terminate();
  failAll("The search model was removed.");
  for (const k of await caches.keys()) if (VERSION_CACHE.test(k) || k === BOOT_CACHE) await caches.delete(k);
  setStatus({ state: "none", done: 0, error: "" });
}

export function useSemanticStatus(): SemanticStatus {
  useEffect(() => {
    if (status.state === "checking") void refreshSemanticStatus();
  }, []);
  return useSyncExternalStore(subscribe, () => status, () => status);
}

// ---- searching ---------------------------------------------------------------------------------------

export interface MeaningHit {
  book: number;
  chapter: number;
  verse: number;
  score: number;
}

// The verses closest in meaning to `text`, or null when the model isn't on this device (it never downloads by itself here).
export async function meaningHits(text: string, limit = 40): Promise<{ hits: MeaningHit[]; ms: number } | null> {
  if (!supported() || status.state !== "ready" || text.trim().length < 3) return null;
  try {
    return await call<{ hits: MeaningHit[]; ms: number }>({ cmd: "search", text, limit });
  } catch {
    return null;
  }
}

const MIN_SCORE = 0.5; // below this the closest verse is usually a coincidence
const RELATIVE = 0.78; // ...and only those nearly as close as the best one are shown

export interface MeaningPassage {
  book: number;
  chapter: number;
  from: number;
  to: number;
  score: number;
}

// Neighbouring verses become one passage ("Mark 5:25-27"); the best few passages, best first.
export function groupHits(hits: MeaningHit[], maxPassages = 5): MeaningPassage[] {
  const sorted = [...hits].sort((a, b) => b.score - a.score);
  if (!sorted.length || sorted[0].score < MIN_SCORE) return [];
  const floor = Math.max(MIN_SCORE, sorted[0].score * RELATIVE);
  const out: MeaningPassage[] = [];
  for (const h of sorted) {
    if (h.score < floor) break;
    const near = out.find((p) => p.book === h.book && p.chapter === h.chapter && h.verse >= p.from - 2 && h.verse <= p.to + 2 && Math.max(p.to, h.verse) - Math.min(p.from, h.verse) < 6);
    if (near) {
      near.from = Math.min(near.from, h.verse);
      near.to = Math.max(near.to, h.verse);
    } else if (out.length < maxPassages) out.push({ book: h.book, chapter: h.chapter, from: h.verse, to: h.verse, score: h.score });
  }
  return out.sort((a, b) => b.score - a.score);
}

// Passages in the shape the search results already show, with the real words from the chosen Bible (`loadChapter` reads it).
export async function meaningSuggestions(text: string, loadChapter: (book: number, chapter: number) => Promise<Passage>): Promise<ScriptureSuggestion[] | null> {
  const found = await meaningHits(text);
  if (!found) return null;
  const out: ScriptureSuggestion[] = [];
  for (const p of groupHits(found.hits)) {
    try {
      const ch = await loadChapter(p.book, p.chapter);
      const verses = ch.verses.filter((v) => v.n >= p.from && v.n <= p.to);
      if (!verses.length) continue; // this version doesn't have those verses
      const from = verses[0].n;
      const to = verses[verses.length - 1].n;
      out.push({
        book: p.book,
        chapter: p.chapter,
        bookName: ch.bookName,
        from,
        to,
        reference: `${ch.bookName} ${p.chapter}:${from}${to > from ? `-${to}` : ""}`,
        reason: "Close in meaning to what you typed · found on this device",
        verses,
      });
    } catch {
      // that chapter isn't available in this version
    }
  }
  return out;
}

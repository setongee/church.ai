"use client";

// What helps a Bible search beyond its words, all of it available with no internet: the built-in stories and topics ("prodigal son",
// "walking on water") and, once downloaded, the on-device search by meaning (semantic.ts). Both come back as passages in the shape the
// search results already show.
import type { Passage, ScriptureSuggestion } from "../present";
import { bookFromName } from "./bibleLocal";
import { topicPassages } from "./bibleTopics";
import { meaningSuggestions } from "./semantic";

type LoadChapter = (book: number, chapter: number) => Promise<Passage>;

async function topicSuggestions(text: string, loadChapter: LoadChapter): Promise<ScriptureSuggestion[]> {
  const out: ScriptureSuggestion[] = [];
  for (const p of topicPassages(text) as { book: string; chapter: number; verseStart: number; verseEnd: number; reason: string }[]) {
    const book = bookFromName(p.book);
    if (!book) continue;
    try {
      const ch = await loadChapter(book, p.chapter);
      const to = Math.max(Math.min(p.verseEnd, p.verseStart + 14), p.verseStart);
      const verses = ch.verses.filter((v) => v.n >= p.verseStart && v.n <= to);
      if (!verses.length) continue;
      const from = verses[0].n;
      const last = verses[verses.length - 1].n;
      out.push({ book, chapter: p.chapter, bookName: ch.bookName, from, to: last, reference: `${ch.bookName} ${p.chapter}:${from}${last > from ? `-${last}` : ""}`, reason: p.reason, verses });
    } catch {
      // not in this version
    }
  }
  return out;
}

const overlaps = (a: ScriptureSuggestion, b: ScriptureSuggestion) => a.book === b.book && a.chapter === b.chapter && a.from <= b.to && b.from <= a.to;

// Stories/topics first (they are exact), then what is close in meaning; nothing that repeats a passage already listed.
export async function assistedSuggestions(text: string, loadChapter: LoadChapter, opts: { topics: boolean; have?: ScriptureSuggestion[] }): Promise<ScriptureSuggestion[]> {
  const q = text.trim();
  const out: ScriptureSuggestion[] = [];
  const add = (list: ScriptureSuggestion[]) => {
    for (const s of list) if (![...(opts.have ?? []), ...out].some((x) => overlaps(x, s))) out.push(s);
  };
  if (opts.topics) add(await topicSuggestions(q, loadChapter));
  add((await meaningSuggestions(q, loadChapter)) ?? []);
  return out;
}

"use client";

// The Scripture section on a phone. The desktop panel puts books, chapters and verses in three columns next to each other; on a phone
// that is unreadable, so here they become three buttons (Book / Chapter / Verse). Each opens a bottom sheet of big boxes: pick a book and
// it moves on to its chapters, pick a chapter and it moves on to its verses. Search is a sheet too, with the Assisted / Custom switch.
// ScripturePanel owns all the state and does the work; this only shows it.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Archive, CalendarPlus, ChevronDown, Library, Loader2, Search, Sparkles, X } from "lucide-react";
import type { BibleMeta, BookInfo, Passage, SmartResult } from "@/lib/present";
import { btnGhost, btnPrimary, Modal } from "./ui";
import { HeardButton } from "./HeardButton";

type Range = { from: number; to: number };
type SmartFound = Extract<SmartResult, { type: "smart" }>;

export interface PhoneScriptureProps {
  bibles: BibleMeta[];
  versionId: string;
  setVersionId: (id: string) => void;
  onManage?: () => void;
  books: BookInfo[];
  book: number;
  chapter: number;
  passage: Passage | null;
  sel: Range | null;
  goTo: (b: number, c: number, range: Range | null) => void; // open a chapter and highlight some verses (this stages them)
  pickVerse: (n: number) => void;
  setChapter: (c: number) => void;
  loadVerseCount: (book: number, chapter: number) => Promise<number>;
  versionAbbr: string;
  error: string;
  liveReference?: string;
  // search
  q: string;
  setQ: (q: string) => void;
  mode: "assisted" | "custom";
  chooseMode: (m: "assisted" | "custom") => void;
  finding: boolean;
  results: SmartFound | null;
  clearResults: () => void;
  find: (text?: string) => Promise<"opened" | "results" | "error" | "none">;
  armLive: () => void;
  // tools
  canAdd: boolean;
  onAddToSchedule: () => void;
  boxCount: number;
  openBox: () => void;
  saveToBox: () => void;
  boxNote: string;
}

const chip = "inline-flex h-11 items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3.5 text-[15px] font-semibold text-neutral-800 active:bg-neutral-100";
const field = "w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-base text-neutral-900 outline-none transition placeholder:text-neutral-400 focus:border-orange-400 focus:ring-4 focus:ring-orange-500/10";

export function PhoneScripture(p: PhoneScriptureProps) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the slot only exists in the browser, after the page has mounted
    setSlot(document.getElementById("phone-section-bar"));
  }, []);
  const [sheet, setSheet] = useState<"" | "version" | "tools" | "search" | "pick">("");
  const [step, setStep] = useState<"book" | "chapter" | "verse">("book");
  // the search button in the bar
  useEffect(() => {
    const open = () => setSheet("search");
    window.addEventListener("present:search", open);
    return () => window.removeEventListener("present:search", open);
  }, []);

  const bookInfo = p.books.find((b) => b.n === p.book);
  const lastVerse = p.passage?.verses.length ? p.passage.verses[p.passage.verses.length - 1].n : 0;
  const maxChapter = bookInfo?.chapters ?? 1;
  const verseLabel = p.sel ? (p.sel.to > p.sel.from ? `${p.sel.from}–${p.sel.to}` : String(p.sel.from)) : "All";

  // Which verse(s) are on the live screen right now (to mark them in the text)?
  const liveRange = useMemo(() => {
    if (!p.liveReference || !p.passage) return null;
    const head = `${p.passage.bookName} ${p.passage.chapter}:`;
    if (!p.liveReference.startsWith(head)) return null;
    const m = /^(\d+)(?:-(\d+))?/.exec(p.liveReference.slice(head.length));
    return m ? { from: +m[1], to: +(m[2] ?? m[1]) } : null;
  }, [p.liveReference, p.passage]);

  const openPicker = (s: "book" | "chapter" | "verse") => {
    setStep(s);
    setSheet("pick");
  };

  return (
    <>
      {slot &&
        createPortal(
          <>
            <button onClick={() => setSheet("version")} className={chip} aria-label="Bible version">
              {p.versionAbbr || "Bible"} <ChevronDown size={16} className="text-neutral-400" />
            </button>
            <span className="flex-1" />
            {p.boxNote && <span className="text-xs font-semibold text-green-700">{p.boxNote}</span>}
            <button onClick={() => setSheet("tools")} className={`${chip} px-3`} aria-label="Scripture tools">
              ⋯
            </button>
          </>,
          slot,
        )}

      <div>
        <div className="sticky top-[64px] z-10 -mx-3 grid grid-cols-[1.6fr_1fr_1fr] gap-2 bg-neutral-50 px-3 pb-2 pt-3">
          {(
            [
              ["book", "Book", bookInfo?.name ?? "…"],
              ["chapter", "Chapter", String(p.chapter)],
              ["verse", "Verse", verseLabel],
            ] as const
          ).map(([id, label, value]) => (
            <button key={id} onClick={() => openPicker(id)} className="min-h-[56px] rounded-2xl border border-neutral-200 bg-white px-3 py-1.5 text-left active:bg-neutral-100">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-neutral-400">{label}</span>
              <span className="flex items-center justify-between gap-1 text-base font-bold text-neutral-900">
                <span className="truncate">{value}</span>
                <ChevronDown size={16} className="shrink-0 text-neutral-400" />
              </span>
            </button>
          ))}
        </div>

        {p.error && <p className="mb-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{p.error}</p>}

        {p.passage ? (
          <>
            <div className="flex items-baseline justify-between px-0.5 pb-1.5 pt-2">
              <h2 className="text-xl font-bold text-neutral-900">
                {p.passage.bookName} {p.passage.chapter}
              </h2>
              <span className="text-xs font-semibold text-neutral-500">
                {p.versionAbbr} · {lastVerse} verses
              </span>
            </div>
            <div>
              {p.passage.verses.map((v) => {
                const on = p.sel && v.n >= p.sel.from && v.n <= p.sel.to;
                const live = liveRange && v.n >= liveRange.from && v.n <= liveRange.to;
                return (
                  <button key={v.n} data-v={v.n} onClick={() => p.pickVerse(v.n)} className={`mb-1.5 flex w-full gap-3 rounded-2xl border px-3 py-3 text-left text-base leading-relaxed ${on ? "border-orange-500 bg-orange-50" : "border-neutral-200 bg-white"} ${live ? "shadow-[inset_4px_0_0_#dc2626]" : ""}`}>
                    <span className={`mt-1 w-5 shrink-0 text-xs font-bold tabular-nums ${on ? "text-orange-600" : "text-neutral-400"}`}>{v.n}</span>
                    <span className="text-neutral-800">{v.text}</span>
                  </button>
                );
              })}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button disabled={p.chapter <= 1} onClick={() => p.setChapter(p.chapter - 1)} className="min-h-[48px] rounded-xl border border-neutral-200 bg-white text-sm font-semibold text-neutral-700 disabled:opacity-40">
                ‹ Chapter {Math.max(1, p.chapter - 1)}
              </button>
              <button disabled={p.chapter >= maxChapter} onClick={() => p.setChapter(p.chapter + 1)} className="min-h-[48px] rounded-xl border border-neutral-200 bg-white text-sm font-semibold text-neutral-700 disabled:opacity-40">
                Chapter {Math.min(maxChapter, p.chapter + 1)} ›
              </button>
            </div>
          </>
        ) : (
          !p.error && <p className="p-8 text-center text-sm text-neutral-400">Loading…</p>
        )}
      </div>

      {sheet === "version" && (
        <Modal title="Bible version" onClose={() => setSheet("")}>
          <div className="grid grid-cols-2 gap-2">
            {p.bibles.map((v) => (
              <button
                key={v.id}
                onClick={() => {
                  p.setVersionId(v.id);
                  setSheet("");
                }}
                className={`min-h-[56px] rounded-xl border px-3 text-left ${v.id === p.versionId ? "border-orange-500 bg-orange-50 text-orange-700" : "border-neutral-200 text-neutral-800"}`}
              >
                <span className="block text-[15px] font-bold">{v.abbr}</span>
                <span className="block truncate text-xs text-neutral-500">{v.name}</span>
              </button>
            ))}
          </div>
          <p className="mt-3 text-xs text-neutral-500">Versions saved on this phone work with no internet.</p>
          {p.onManage && (
            <button
              onClick={() => {
                setSheet("");
                p.onManage?.();
              }}
              className={`${btnGhost} mt-3 w-full max-sm:min-h-[48px]!`}
            >
              <Library size={16} /> Get more Bibles
            </button>
          )}
        </Modal>
      )}

      {sheet === "tools" && (
        <Modal title="Scripture tools" onClose={() => setSheet("")}>
          <div className="space-y-2">
            <ToolRow
              icon={<CalendarPlus size={20} />}
              label="Add to schedule"
              hint={p.canAdd ? undefined : "Pick a verse first"}
              disabled={!p.canAdd}
              onClick={() => {
                p.onAddToSchedule();
                setSheet("");
              }}
            />
            <ToolRow
              icon={<Archive size={20} />}
              label="Save to scripture box"
              disabled={!p.canAdd}
              onClick={() => {
                p.saveToBox();
                setSheet("");
              }}
            />
            <ToolRow
              icon={<Archive size={20} />}
              label="Open the scripture box"
              hint={p.boxCount ? String(p.boxCount) : undefined}
              onClick={() => {
                setSheet("");
                p.openBox();
              }}
            />
            <div className="flex min-h-[52px] items-center rounded-xl border border-neutral-200 px-2">
              <HeardButton />
              <span className="ml-1 text-xs text-neutral-500">Scriptures caught from the preacher</span>
            </div>
          </div>
        </Modal>
      )}

      {sheet === "search" && (
        <SearchSheet
          {...p}
          onClose={() => setSheet("")}
        />
      )}

      {sheet === "pick" && <PickerSheet {...p} step={step} setStep={setStep} onClose={() => setSheet("")} />}
    </>
  );
}

function ToolRow({ icon, label, hint, disabled, onClick }: { icon: ReactNode; label: string; hint?: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} disabled={disabled} className="flex min-h-[56px] w-full items-center gap-3 rounded-xl border border-neutral-200 px-4 text-left text-[15px] font-semibold text-neutral-800 active:bg-neutral-100 disabled:opacity-40">
      <span className="text-neutral-500">{icon}</span>
      <span className="flex-1">{label}</span>
      {hint && <span className="text-xs font-medium text-neutral-400">{hint}</span>}
    </button>
  );
}

// ---- search -----------------------------------------------------------------------------------------------------

function SearchSheet(p: PhoneScriptureProps & { onClose: () => void }) {
  const run = async (text?: string) => {
    if (text !== undefined) p.setQ(text);
    const r = await p.find(text);
    if (r === "opened") p.onClose(); // a plain reference opens the chapter, nothing to choose from
  };
  const pick = (book: number, chapter: number, from: number, to: number, live: boolean) => {
    p.goTo(book, chapter, { from, to });
    if (live) p.armLive();
    p.clearResults();
    p.onClose();
  };
  const examples = ["John 3:16", "Psalm 23", "daniel 3 2", "the prodigal son"];
  const r = p.results;
  return (
    <Modal title="Search scripture" onClose={p.onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
      >
        <div className="relative">
          <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input
            autoFocus
            value={p.q}
            onChange={(e) => p.setQ(e.target.value)}
            enterKeyHint="search"
            placeholder={p.mode === "assisted" ? "Verse, topic or what you remember…" : "Reference or words, e.g. dan 3 2"}
            className={`${field} h-[52px] pl-10 pr-10`}
          />
          {p.q && (
            <button type="button" onClick={() => p.setQ("")} aria-label="Clear" className="absolute right-1.5 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center text-neutral-400">
              <X size={18} />
            </button>
          )}
        </div>
      </form>
      <div className="mt-3 grid grid-cols-2 gap-1 rounded-2xl bg-neutral-100 p-1" role="tablist" aria-label="Search type">
        <button role="tab" aria-selected={p.mode === "assisted"} onClick={() => p.chooseMode("assisted")} className={`flex h-11 items-center justify-center gap-1.5 rounded-xl text-sm font-bold ${p.mode === "assisted" ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-500"}`}>
          <Sparkles size={15} /> Assisted
        </button>
        <button role="tab" aria-selected={p.mode === "custom"} onClick={() => p.chooseMode("custom")} className={`flex h-11 items-center justify-center rounded-xl text-sm font-bold ${p.mode === "custom" ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-500"}`}>
          Custom
        </button>
      </div>
      <p className="mb-3 mt-2 px-0.5 text-xs leading-snug text-neutral-500">
        {p.mode === "assisted" ? "Understands quotes, topics and messy references: “the woman with the issue of blood”." : "Exact: a reference (daniel 3 2, jn 3:16) or words in the verse. Works with no internet."}
      </p>
      <button onClick={() => void run()} disabled={!p.q.trim() || p.finding} className={`${btnPrimary} mb-3 w-full max-sm:min-h-[48px]!`}>
        {p.finding ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />} {p.finding ? "Finding…" : "Search"}
      </button>

      {!r && !p.finding && (
        <div className="flex flex-wrap gap-2">
          {examples.map((x) => (
            <button key={x} onClick={() => void run(x)} className="h-10 rounded-full bg-neutral-100 px-4 text-sm font-semibold text-neutral-700 active:bg-neutral-200">
              {x}
            </button>
          ))}
        </div>
      )}
      {r && (
        <div className="space-y-2.5">
          {!r.ai && <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">AI search isn’t reachable, so these are built-in story and topic matches and word search.</p>}
          {r.suggestions.map((sg, i) => (
            <div key={`${sg.book}-${sg.chapter}-${sg.from}-${sg.to}`} className="rounded-2xl border border-neutral-200 p-3.5">
              {i === 0 && <p className="mb-1 text-[11px] font-bold text-orange-700">Best match</p>}
              <p className="flex items-baseline justify-between gap-2 text-[15px] font-bold text-neutral-900">
                {sg.reference}
                <span className="text-xs font-semibold text-neutral-400">{p.versionAbbr}</span>
              </p>
              {sg.reason && <p className="text-xs text-neutral-400">{sg.reason}</p>}
              <p className="mb-3 mt-1 line-clamp-4 text-[15px] leading-relaxed text-neutral-700">{sg.verses.length > 1 ? sg.verses.map((v) => `${v.n} ${v.text}`).join(" ") : sg.verses[0]?.text}</p>
              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => pick(sg.book, sg.chapter, sg.from, sg.to, false)} className={`${btnGhost} max-sm:min-h-[44px]!`}>
                  Stage
                </button>
                <button onClick={() => pick(sg.book, sg.chapter, sg.from, sg.to, true)} className={`${btnPrimary} max-sm:min-h-[44px]!`}>
                  Go live
                </button>
              </div>
            </div>
          ))}
          {r.keyword.results.length > 0 && (
            <>
              {r.suggestions.length > 0 && <p className="px-1 pt-1 text-[11px] font-bold uppercase tracking-widest text-neutral-400">Word matches{r.keyword.total > r.keyword.results.length ? ` (${r.keyword.total})` : ""}</p>}
              {r.keyword.results.map((k) => (
                <div key={`${k.book}-${k.chapter}-${k.verse}`} className="rounded-2xl border border-neutral-200 p-3.5">
                  <p className="text-sm font-bold text-orange-700">
                    {k.bookName} {k.chapter}:{k.verse}
                  </p>
                  <p className="mb-3 mt-0.5 text-[15px] leading-relaxed text-neutral-700">{k.text}</p>
                  <div className="grid grid-cols-2 gap-2">
                    <button onClick={() => pick(k.book, k.chapter, k.verse, k.verse, false)} className={`${btnGhost} max-sm:min-h-[44px]!`}>
                      Stage
                    </button>
                    <button onClick={() => pick(k.book, k.chapter, k.verse, k.verse, true)} className={`${btnPrimary} max-sm:min-h-[44px]!`}>
                      Go live
                    </button>
                  </div>
                </div>
              ))}
            </>
          )}
          {!r.suggestions.length && !r.keyword.results.length && <p className="p-6 text-center text-sm text-neutral-500">{r.ai ? "No scriptures found. Try rewording it." : "No matches. Try a reference (like Mark 5:25) or fewer words."}</p>}
        </div>
      )}
    </Modal>
  );
}

// ---- Book / Chapter / Verse: one sheet, three steps -------------------------------------------------------------

function PickerSheet(p: PhoneScriptureProps & { step: "book" | "chapter" | "verse"; setStep: (s: "book" | "chapter" | "verse") => void; onClose: () => void }) {
  const { step, setStep } = p;
  const [bookN, setBookN] = useState(p.book);
  const [chapterN, setChapterN] = useState(p.chapter);
  const [testament, setTestament] = useState<"ot" | "nt">(p.book >= 40 ? "nt" : "ot");
  const [range, setRange] = useState(false);
  const [first, setFirst] = useState(0);
  const book = p.books.find((b) => b.n === bookN);
  const chapters = book?.chapters ?? 0;

  // How many verses the chosen chapter has: from what is already open, or fetched.
  const have = bookN === p.book && chapterN === p.chapter && p.passage?.verses.length ? p.passage.verses[p.passage.verses.length - 1].n : 0;
  const [fetched, setFetched] = useState({ key: "", n: 0 });
  const load = useRef(p.loadVerseCount);
  useEffect(() => {
    load.current = p.loadVerseCount;
  });
  useEffect(() => {
    if (step !== "verse" || have || !chapterN) return;
    let stale = false;
    const key = `${bookN}:${chapterN}`;
    load
      .current(bookN, chapterN)
      .then((n) => !stale && setFetched({ key, n }))
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, [step, bookN, chapterN, have]);
  const count = have || (fetched.key === `${bookN}:${chapterN}` ? fetched.n : 0);

  const done = (from: number | null, to?: number) => {
    p.goTo(bookN, chapterN, from ? { from: Math.min(from, to ?? from), to: Math.max(from, to ?? from) } : null);
    p.onClose();
  };
  const title = step === "book" ? "Choose a book" : step === "chapter" ? "Choose a chapter" : "Choose a verse";
  const tab = (id: "book" | "chapter" | "verse", label: string, value: string, off: boolean) => (
    <button key={id} onClick={() => !off && setStep(id)} className={`min-h-[52px] rounded-xl border px-3 py-1.5 text-left ${step === id ? "border-orange-500 bg-orange-50" : "border-neutral-200"} ${off ? "opacity-45" : ""}`}>
      <span className="block text-[10px] font-bold uppercase tracking-wider text-neutral-400">{label}</span>
      <span className="block truncate text-[15px] font-bold text-neutral-900">{value}</span>
    </button>
  );

  return (
    <Modal title={title} onClose={p.onClose}>
      <div className="mb-3 grid grid-cols-3 gap-1.5">
        {tab("book", "Book", book?.name ?? "Choose", false)}
        {tab("chapter", "Chapter", step === "book" && bookN !== p.book ? "–" : String(chapterN || "–"), !bookN)}
        {tab("verse", "Verse", "–", !chapterN)}
      </div>

      {step === "book" && (
        <>
          <div className="mb-3 grid grid-cols-2 gap-1 rounded-2xl bg-neutral-100 p-1" role="tablist">
            {(["ot", "nt"] as const).map((t) => (
              <button key={t} role="tab" aria-selected={testament === t} onClick={() => setTestament(t)} className={`h-11 rounded-xl text-sm font-bold ${testament === t ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-500"}`}>
                {t === "ot" ? "Old Testament" : "New Testament"}
              </button>
            ))}
          </div>
          <div className="grid max-h-[52dvh] grid-cols-2 gap-2 overflow-y-auto pr-0.5">
            {p.books
              .filter((b) => (testament === "nt" ? b.n >= 40 : b.n < 40))
              .map((b) => (
                <button
                  key={b.n}
                  data-book={b.n}
                  onClick={() => {
                    if (b.n !== bookN) setChapterN(0);
                    setBookN(b.n);
                    setStep("chapter");
                  }}
                  className={`min-h-[52px] truncate rounded-xl border px-3.5 text-left text-[15px] font-semibold ${b.n === bookN ? "border-orange-500 bg-orange-50 text-orange-700" : "border-neutral-200 text-neutral-800 active:bg-neutral-100"}`}
                >
                  {b.name}
                </button>
              ))}
          </div>
        </>
      )}

      {step === "chapter" && book && (
        <>
          <p className="mb-2 flex justify-between text-[11px] font-bold uppercase tracking-widest text-neutral-400">
            <span>{book.name}</span>
            <span>{chapters} chapters</span>
          </p>
          <div className="grid max-h-[52dvh] grid-cols-5 gap-2 overflow-y-auto pr-0.5">
            {Array.from({ length: chapters }, (_, i) => i + 1).map((c) => (
              <button
                key={c}
                data-ch={c}
                onClick={() => {
                  setChapterN(c);
                  setFirst(0);
                  setStep("verse");
                }}
                className={`aspect-square min-h-[48px] rounded-xl border text-base font-bold ${c === chapterN ? "border-orange-500 bg-orange-600 text-[#ffffff]" : "border-neutral-200 text-neutral-800 active:bg-neutral-100"}`}
              >
                {c}
              </button>
            ))}
          </div>
        </>
      )}

      {step === "verse" && (
        <>
          <div className="mb-3 flex gap-2">
            <button onClick={() => done(null)} className={`${btnGhost} flex-1 max-sm:min-h-[44px]!`}>
              Just open the chapter
            </button>
            <button
              onClick={() => {
                setRange((r) => !r);
                setFirst(0);
              }}
              aria-pressed={range}
              className={`flex min-h-[44px] flex-1 items-center justify-center rounded-xl border px-3 text-sm font-semibold ${range ? "border-orange-500 bg-orange-50 text-orange-700" : "border-neutral-200 text-neutral-700"}`}
            >
              {range ? (first ? "Now tap the last verse" : "Range: tap 2 verses") : "Select a range"}
            </button>
          </div>
          <p className="mb-2 flex justify-between text-[11px] font-bold uppercase tracking-widest text-neutral-400">
            <span>
              {book?.name} {chapterN}
            </span>
            <span>{count ? `${count} verses` : ""}</span>
          </p>
          {count === 0 ? (
            <p className="flex items-center justify-center gap-2 py-8 text-sm text-neutral-400">
              <Loader2 size={15} className="animate-spin" /> Loading…
            </p>
          ) : (
            <div className="grid max-h-[52dvh] grid-cols-6 gap-2 overflow-y-auto pr-0.5">
              {Array.from({ length: count }, (_, i) => i + 1).map((v) => (
                <button
                  key={v}
                  data-vs={v}
                  onClick={() => {
                    if (range && !first) setFirst(v);
                    else if (range) done(first, v);
                    else done(v);
                  }}
                  className={`aspect-square min-h-[48px] rounded-xl border text-base font-bold ${first === v ? "border-orange-500 bg-orange-600 text-[#ffffff]" : "border-neutral-200 text-neutral-800 active:bg-neutral-100"}`}
                >
                  {v}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </Modal>
  );
}

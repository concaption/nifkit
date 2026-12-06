"use client";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { Download, Pencil, Plus, Trash2, Upload } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import MdLite from "@/components/start/focus/MdLite";
import StudySession from "@/components/start/focus/StudySession";
import {
  DEFAULT_NEW_PER_DAY,
  MAX_TEXT,
  addDeck,
  cardsToDelimited,
  deckCounts,
  deleteCards,
  deleteDeck,
  exportBackup,
  importBackup,
  isNew,
  newCard,
  parseCards,
  putCards,
  saveDeck,
  useCards,
  type Card,
  type CardData,
} from "@/lib/focus/cards";
import { dayOf, saveFile } from "@/lib/focus/idb";
import { Check, ErrorText, FileDrop, Stat, Stats, fmt, type ToolProps } from "./kit";
import { intlLocale } from "@/lib/i18n";

// Flashcards with SM-2 spaced repetition: decks, markdown-lite cards, a due queue and study sessions, CSV/TSV and
// Anki plain-text import, CSV/TSV/JSON export. Everything lives in this browser's IndexedDB ("nifkit-cards").
type View = "study" | "cards" | "io";
const PAGE = 100;

function CardRow({ c, t }: { c: Card; t: Record<string, string> }) {
  const [edit, setEdit] = useState(false);
  const [front, setFront] = useState(c.front);
  const [back, setBack] = useState(c.back);
  const locale = typeof document !== "undefined" ? intlLocale(document.documentElement.lang) || "en" : "en";
  const due = isNew(c) ? t.statusNew : c.due <= Date.now() ? t.statusDue : fmt(t.statusNext, { d: new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" }).format(new Date(c.due)) });
  if (edit)
    return (
      <li className="space-y-2 rounded-xl border border-border bg-surface-section p-3">
        <div className="grid gap-2 sm:grid-cols-2">
          <Textarea label={t.front} value={front} onChange={(e) => setFront(e.target.value)} rows={3} dir="auto" maxLength={MAX_TEXT} />
          <Textarea label={t.back} value={back} onChange={(e) => setBack(e.target.value)} rows={3} dir="auto" maxLength={MAX_TEXT} />
        </div>
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={() => (setEdit(false), setFront(c.front), setBack(c.back))}>
            {t.cancel}
          </Button>
          <Button size="sm" variant="primary" disabled={!front.trim() || !back.trim()} onClick={() => (void putCards([{ ...c, front: front.trim(), back: back.trim() }]), setEdit(false))}>
            {t.save}
          </Button>
        </div>
      </li>
    );
  return (
    <li className="flex items-start gap-2 rounded-xl border border-border bg-surface-card p-3">
      <div className="grid min-w-0 flex-1 gap-1 sm:grid-cols-2 sm:gap-4">
        <MdLite text={c.front} className="min-w-0 break-words text-[13.5px] text-text-primary" />
        <MdLite text={c.back} className="min-w-0 break-words text-[13.5px] text-text-secondary" />
      </div>
      <span className="shrink-0 pt-0.5 text-[11.5px] text-text-tertiary">{due}</span>
      <IconButton label={t.edit} size="sm" onClick={() => setEdit(true)}>
        <Pencil aria-hidden="true" />
      </IconButton>
      <IconButton label={t.deleteCard} size="sm" variant="danger" onClick={() => void deleteCards([c.id])}>
        <Trash2 aria-hidden="true" />
      </IconButton>
    </li>
  );
}

function Cards({ t, data, deck }: { t: Record<string, string>; data: CardData; deck: string }) {
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [q, setQ] = useState("");
  const [n, setN] = useState(PAGE);
  const dq = useDeferredValue(q.trim().toLowerCase());
  const mine = useMemo(() => data.cards.filter((c) => c.deck === deck && (!dq || c.front.toLowerCase().includes(dq) || c.back.toLowerCase().includes(dq))).reverse(), [data.cards, deck, dq]);
  const add = () => {
    if (!front.trim() || !back.trim()) return;
    void putCards([newCard(deck, front.trim(), back.trim())]);
    setFront("");
    setBack("");
    document.getElementById("fc-front")?.focus();
  };
  return (
    <div className="space-y-4">
      <form
        className="panel space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            add();
          }
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Textarea id="fc-front" label={t.front} value={front} onChange={(e) => setFront(e.target.value)} rows={3} dir="auto" maxLength={MAX_TEXT} placeholder={t.frontPh} />
          <Textarea label={t.back} value={back} onChange={(e) => setBack(e.target.value)} rows={3} dir="auto" maxLength={MAX_TEXT} placeholder={t.backPh} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[12px] text-text-tertiary">{t.mdHint}</p>
          <Button type="submit" size="sm" variant="primary" className="gap-1.5" disabled={!front.trim() || !back.trim()}>
            <Plus size={14} aria-hidden="true" />
            {t.addCard}
          </Button>
        </div>
      </form>
      <input value={q} onChange={(e) => (setQ(e.target.value), setN(PAGE))} placeholder={t.search} aria-label={t.search} dir="auto" className="field h-10" />
      {!mine.length ? (
        <p className="text-[13px] text-text-tertiary">{dq ? t.noMatch : t.noCards}</p>
      ) : (
        <ul className="space-y-2">
          {mine.slice(0, n).map((c) => (
            <CardRow key={c.id} c={c} t={t} />
          ))}
        </ul>
      )}
      {mine.length > n && (
        <Button size="sm" variant="ghost" onClick={() => setN(n + PAGE)}>
          {fmt(t.showMore, { n: Math.min(PAGE, mine.length - n) })}
        </Button>
      )}
    </div>
  );
}

function ImportExport({ t, c, data, deck, onDeck }: { t: Record<string, string>; c: Record<string, string>; data: CardData; deck: string; onDeck: (id: string) => void }) {
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [header, setHeader] = useState(false);
  const [target, setTarget] = useState<"current" | "new">("current");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const parsed = useMemo(() => (text.trim() ? parseCards(text, header) : null), [text, header]);
  const deckName = data.decks.find((d) => d.id === deck)?.name ?? "deck";
  const slug = deckName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "deck";

  const load = async (f: File) => {
    setErr("");
    setMsg("");
    const body = await f.text();
    if (/\.json$/i.test(f.name) || body.trimStart().startsWith("{")) {
      const n = await importBackup(body);
      if (n < 0) setErr(t.badBackup);
      else setMsg(fmt(t.imported, { n }));
      return;
    }
    setText(body);
    setName(f.name.replace(/\.[^.]+$/, "").slice(0, 80));
  };
  const run = async () => {
    if (!parsed?.pairs.length) return;
    let id = deck;
    if (target === "new" || !deck) {
      id = await addDeck(name.trim() || t.importedDeck);
      onDeck(id);
    }
    await putCards(parsed.pairs.slice(0, 20000).map(([f, b], i) => newCard(id, f, b, i)));
    setMsg(fmt(t.imported, { n: Math.min(20000, parsed.pairs.length) }));
    setText("");
  };

  return (
    <div className="space-y-4">
      <section className="panel space-y-3" aria-labelledby="fc-import">
        <h2 id="fc-import" className="text-[14px] font-semibold text-text-primary">
          {t.importTitle}
        </h2>
        <p className="text-[13px] leading-5 text-text-secondary">{t.importHelp}</p>
        <FileDrop accept=".csv,.tsv,.txt,.json,text/csv,text/plain,application/json" onFiles={(f) => f[0] && void load(f[0])} c={c} compact />
        <Textarea label={t.paste} value={text} onChange={(e) => setText(e.target.value)} rows={5} dir="auto" placeholder={t.pastePh} className="font-mono text-[12.5px]" />
        <div className="flex flex-wrap items-center gap-4">
          <Check label={t.hasHeader} v={header} set={setHeader} />
          <Segmented
            value={target}
            onChange={setTarget}
            label={t.importInto}
            options={[
              { value: "current", label: fmt(t.intoDeck, { name: deckName }) },
              { value: "new", label: t.intoNew },
            ]}
          />
          {target === "new" && <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t.deckName} aria-label={t.deckName} dir="auto" maxLength={80} className="field h-9 w-48" />}
        </div>
        {parsed && (
          <p className="text-[13px] text-text-secondary" role="status">
            {fmt(t.preview, { n: parsed.pairs.length, s: parsed.skipped, sep: parsed.sep === "\t" ? "Tab" : parsed.sep })}
          </p>
        )}
        {parsed && parsed.pairs.length > 0 && (
          <ul className="max-h-48 space-y-1 overflow-auto rounded-xl border border-border p-2 text-[12.5px]">
            {parsed.pairs.slice(0, 5).map(([f, b], i) => (
              <li key={i} className="grid grid-cols-2 gap-3" dir="auto">
                <span className="truncate text-text-primary">{f}</span>
                <span className="truncate text-text-secondary">{b}</span>
              </li>
            ))}
          </ul>
        )}
        <Button variant="primary" size="sm" className="gap-1.5" disabled={!parsed?.pairs.length} onClick={() => void run()}>
          <Upload size={14} aria-hidden="true" />
          {t.importBtn}
        </Button>
        {msg && (
          <p className="text-[13px] text-semantic-success" role="status">
            {msg}
          </p>
        )}
        <ErrorText msg={err} />
      </section>
      <section className="panel space-y-3" aria-labelledby="fc-export">
        <h2 id="fc-export" className="text-[14px] font-semibold text-text-primary">
          {t.exportTitle}
        </h2>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["CSV", () => saveFile(cardsToDelimited(data.cards.filter((x) => x.deck === deck), ","), `${slug}.csv`, "text/csv;charset=utf-8")],
              ["TSV (Anki)", () => saveFile(cardsToDelimited(data.cards.filter((x) => x.deck === deck), "\t"), `${slug}.txt`, "text/tab-separated-values;charset=utf-8")],
              [t.backupDeck, () => saveFile(exportBackup(data, deck), `nifkit-flashcards-${slug}-${dayOf()}.json`)],
              [t.backupAll, () => saveFile(exportBackup(data), `nifkit-flashcards-${dayOf()}.json`)],
            ] as const
          ).map(([label, fn]) => (
            <Button key={label} size="sm" variant="secondary" className="gap-1.5" disabled={!data.cards.length} onClick={fn}>
              <Download size={14} aria-hidden="true" />
              {label}
            </Button>
          ))}
        </div>
        <p className="text-[12.5px] leading-5 text-text-tertiary">{t.exportHelp}</p>
      </section>
    </div>
  );
}

export default function Flashcards({ t, c }: ToolProps) {
  const data = useCards();
  const [deck, setDeck] = useState<string>("");
  const [view, setView] = useState<View>("study");
  const [studyAll, setStudyAll] = useState(false);
  const [reverse, setReverse] = useState(false);
  const [newName, setNewName] = useState<string | null>(null);
  const [rename, setRename] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [session, setSession] = useState(0);

  // Pick a deck once data arrives (or after the current one is deleted).
  useEffect(() => {
    if (!data) return;
    if (!data.decks.some((d) => d.id === deck)) setDeck(data.decks[0]?.id ?? "");
  }, [data, deck]);
  useEffect(() => setConfirmDel(false), [deck]);

  if (!data) return <div className="skeleton h-64 rounded-2xl" aria-hidden="true" />;
  const cur = data.decks.find((d) => d.id === deck);
  const counts = cur ? deckCounts(data, cur.id) : null;
  const allDue = data.decks.reduce((a, d) => {
    const n = deckCounts(data, d.id);
    return a + n.due + n.fresh;
  }, 0);

  const create = async () => {
    const id = await addDeck(newName?.trim() || t.untitled);
    setDeck(id);
    setNewName(null);
    setView("cards");
  };

  if (!data.decks.length && newName === null)
    return (
      <div className="panel space-y-3 text-center">
        <p className="text-[15px] font-semibold text-text-primary">{t.welcome}</p>
        <p className="text-[13px] leading-5 text-text-secondary">{t.welcomeDesc}</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button variant="primary" className="gap-1.5" onClick={() => setNewName("")}>
            <Plus size={15} aria-hidden="true" />
            {t.newDeck}
          </Button>
          <Button
            variant="secondary"
            onClick={async () => {
              const id = await addDeck(t.sampleDeck);
              await putCards(
                t.sampleCards
                  .split("\n")
                  .map((l) => l.split("|"))
                  .filter((p) => p.length === 2)
                  .map(([f, b], i) => newCard(id, f, b, i)),
              );
              setDeck(id);
            }}
          >
            {t.trySample}
          </Button>
        </div>
      </div>
    );

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <div className="flex flex-wrap items-end gap-2">
          {newName !== null ? (
            <form
              className="flex min-w-0 flex-1 flex-wrap gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void create();
              }}
            >
              <input autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={t.deckName} aria-label={t.deckName} dir="auto" maxLength={80} className="field h-9 min-w-0 flex-1" />
              <Button type="submit" size="sm" variant="primary">
                {t.create}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setNewName(null)}>
                {t.cancel}
              </Button>
            </form>
          ) : rename !== null && cur ? (
            <form
              className="flex min-w-0 flex-1 flex-wrap gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (rename.trim()) void saveDeck({ ...cur, name: rename });
                setRename(null);
              }}
            >
              <input autoFocus value={rename} onChange={(e) => setRename(e.target.value)} aria-label={t.deckName} dir="auto" maxLength={80} className="field h-9 min-w-0 flex-1" />
              <Button type="submit" size="sm" variant="primary">
                {t.save}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setRename(null)}>
                {t.cancel}
              </Button>
            </form>
          ) : (
            <>
              <Select size="sm" label={t.deck} value={deck} onChange={(v) => (setDeck(v), setStudyAll(false))} containerClassName="min-w-0 flex-[1_1_12rem]" options={data.decks.map((d) => ({ value: d.id, label: d.name }))} />
              <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => setNewName("")}>
                <Plus size={14} aria-hidden="true" />
                {t.newDeck}
              </Button>
              {cur && (
                <IconButton label={t.renameDeck} variant="secondary" onClick={() => setRename(cur.name)}>
                  <Pencil aria-hidden="true" />
                </IconButton>
              )}
              {cur &&
                (confirmDel ? (
                  <Button size="sm" variant="danger" onClick={() => void deleteDeck(cur.id, data.cards)}>
                    {fmt(t.confirmDeleteDeck, { n: counts?.total ?? 0 })}
                  </Button>
                ) : (
                  <IconButton label={t.deleteDeck} variant="danger" onClick={() => setConfirmDel(true)}>
                    <Trash2 aria-hidden="true" />
                  </IconButton>
                ))}
            </>
          )}
        </div>
        {counts && (
          <Stats>
            <Stat label={t.due} value={counts.due} />
            <Stat label={t.newToday} value={counts.fresh} hint={fmt(t.unseen, { n: counts.unseen })} />
            <Stat label={t.total} value={counts.total} />
          </Stats>
        )}
      </div>
      {cur && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Segmented
              value={view}
              onChange={setView}
              label={t.view}
              options={[
                { value: "study", label: t.study },
                { value: "cards", label: t.cards, count: counts?.total },
                { value: "io", label: t.io },
              ]}
            />
          </div>
          {view === "study" && (
            <section className="panel space-y-3" aria-label={t.study}>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <Check label={fmt(t.studyAll, { n: allDue })} v={studyAll} set={(v) => (setStudyAll(v), setSession((x) => x + 1))} />
                <Check label={t.reverse} v={reverse} set={setReverse} />
                <div className="ms-auto">
                  <NumberField
                    label={t.newPerDay}
                    value={cur.newPerDay ?? DEFAULT_NEW_PER_DAY}
                    onChange={(v) => v != null && void saveDeck({ ...cur, newPerDay: v })}
                    min={0}
                    max={999}
                    className="w-40"
                  />
                </div>
              </div>
              <StudySession key={`${studyAll ? "all" : deck}-${session}`} s={t} data={data} deck={studyAll ? null : deck} hotkeys reverse={reverse} onExit={() => setSession((x) => x + 1)} />
              <p className="text-center text-[12px] text-text-tertiary touch:hidden">{t.keys}</p>
            </section>
          )}
          {view === "cards" && <Cards t={t} data={data} deck={deck} />}
          {view === "io" && <ImportExport t={t} c={c} data={data} deck={deck} onDeck={setDeck} />}
        </>
      )}
      {!cur && newName !== null && <p className="text-[13px] text-text-tertiary">{t.welcomeDesc}</p>}
    </div>
  );
}

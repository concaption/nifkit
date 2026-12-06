"use client";
// Dictionary, thesaurus and rhymes. Research and spec: memory/discovery/tool-research/dictionary.md.
// Definitions: Free Dictionary API (Wiktionary, CC BY-SA). Thesaurus, rhymes, related words, suggestions and the
// WordNet fallback: Datamuse. Only the word (and, while typing, the letters typed) is sent.
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Spinner } from "@/components/ui/Spinner";
import { Switch } from "@/components/ui/Switch";
import { ArrowLeft, BookOpen, Search, Volume2, WifiOff } from "@/components/icons";
import { cn } from "@/lib/utils";
import { CopyButton, DownloadButton, EmptyState, ErrorText, Segmented, fmt, useUrlState, type ToolProps } from "./kit";
import { getJson, loadLocal, netKind, pushRecent, saveLocal, type NetErrorKind } from "./_tk-rc-life/net";
import { wordOfTheDay } from "./_tk-rc-life/words";

type Tab = "def" | "syn" | "rhyme" | "rel";
type DmWord = { word: string; score?: number; numSyllables?: number; tags?: string[]; defs?: string[] };
type FdDef = { definition: string; example?: string; synonyms: string[]; antonyms: string[] };
type FdEntry = {
  word: string;
  phonetic?: string;
  phonetics: { text?: string; audio?: string }[];
  meanings: { partOfSpeech: string; definitions: FdDef[]; synonyms: string[]; antonyms: string[] }[];
  license?: { name: string; url: string };
  sourceUrls?: string[];
};
type Def = { source: "wiktionary"; entries: FdEntry[] } | { source: "wordnet"; word: string; ipa?: string; senses: { pos: string; text: string }[] };

const DM = "https://api.datamuse.com";
const enc = encodeURIComponent;
const isPattern = (w: string) => /[?*]/.test(w);
/** The pattern as a whole-word regex (? = one letter, * = any letters), to drop Datamuse's multi-word hits. */
const patternRe = (p: string) => new RegExp(`^${p.toLowerCase().replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\?/g, "[^ ]").replace(/\*/g, "[^ ]*")}$`, "i");
const clean = (w: string) => w.trim().replace(/\s+/g, " ").slice(0, 60);
const freq = (x: DmWord) => Number(x.tags?.find((t) => t.startsWith("f:"))?.slice(2) ?? 0);
const POS: Record<string, string> = { n: "noun", v: "verb", adj: "adjective", adv: "adverb", u: "other" };
const RECENT_KEY = "nifkit:dictionary:recent";

function audioLabel(url: string) {
  const m = url.match(/-(uk|us|au|ca|in|nz|ie)\.mp3$/i);
  return m ? m[1].toUpperCase() : "";
}

async function lookupDef(w: string, signal: AbortSignal): Promise<Def | null> {
  try {
    const entries = await getJson<FdEntry[]>(`https://api.dictionaryapi.dev/api/v2/entries/en/${enc(w.toLowerCase())}`, { signal });
    if (Array.isArray(entries) && entries.length) return { source: "wiktionary", entries };
  } catch (e) {
    const k = netKind(e);
    if (k === "abort" || k === "offline") throw e;
    // Not found, or the service is down: try WordNet through Datamuse below.
  }
  const dm = await getJson<DmWord[]>(`${DM}/words?sp=${enc(w)}&md=dpr&ipa=1&max=1`, { signal });
  const hit = dm[0];
  if (!hit || hit.word.toLowerCase() !== w.toLowerCase() || !hit.defs?.length) return null;
  const ipa = hit.tags?.find((t) => t.startsWith("ipa_pron:"))?.slice(9);
  return {
    source: "wordnet",
    word: hit.word,
    ipa,
    senses: hit.defs.map((d) => {
      const [pos, ...rest] = d.split("\t");
      return { pos: POS[pos] ?? pos, text: rest.join(" ") };
    }),
  };
}

function WordChips({ words, onPick, label }: { words: string[]; onPick: (w: string) => void; label: string }) {
  if (!words.length) return null;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label={label}>
      {words.map((w) => (
        <li key={w}>
          <button
            type="button"
            onClick={() => onPick(w)}
            className="rounded-lg border border-border bg-surface-card px-2.5 py-1 text-sm text-text-primary transition-colors hover:border-brand-primary/50 hover:bg-brand-primary-light/40 focus-visible:outline-2 focus-visible:outline-brand-primary touch:py-2"
          >
            {w}
          </button>
        </li>
      ))}
    </ul>
  );
}

function Section({ title, count, children, actions }: { title: string; count?: number; children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-text-primary">
          {title}
          {count != null && <span className="ms-2 font-normal text-text-tertiary tabular-nums">{count}</span>}
        </h3>
        {actions && <div className="flex flex-wrap gap-1.5">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

export default function Dictionary({ t, c }: ToolProps) {
  const [q, setQ] = useState("");
  const [word, setWord] = useState("");
  const [tab, setTab] = useState<Tab>("def");
  const [trail, setTrail] = useState<string[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const [common, setCommon] = useState(true);
  const [sugs, setSugs] = useState<string[]>([]);
  const [sugIdx, setSugIdx] = useState(-1);
  const [sugOpen, setSugOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<NetErrorKind | "none" | null>(null);
  const [didYouMean, setDidYouMean] = useState<string[]>([]);
  const [def, setDef] = useState<Def | null>(null);
  const [lists, setLists] = useState<Record<string, DmWord[]>>({});
  const [nonce, setNonce] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const wotd = useMemo(() => wordOfTheDay(), []);

  const ready = useUrlState({
    w: { value: word, default: "", maxLen: 60, set: (v: string) => { setWord(clean(v)); setQ(clean(v)); } },
    tab: { value: tab as string, default: "def", set: (v: string) => { if ((["def", "syn", "rhyme", "rel"] as string[]).includes(v)) setTab(v as Tab); } },
  });

  useEffect(() => setRecent(loadLocal<string[]>(RECENT_KEY, [])), []);
  // Open on the word of the day so the page is never empty.
  useEffect(() => {
    if (ready && !word) {
      setWord(wotd);
      setQ(wotd);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const go = useCallback(
    (raw: string, fromTrail = false) => {
      const w = clean(raw);
      if (!w) return;
      setQ(w);
      setSugOpen(false);
      setSugs([]);
      setWord((prev) => {
        if (!fromTrail && prev && prev !== w) setTrail((tr) => [...tr, prev].slice(-30));
        return w;
      });
      if (isPattern(w)) return;
      setRecent((r) => {
        const next = pushRecent(r, w.toLowerCase());
        saveLocal(RECENT_KEY, next);
        return next;
      });
    },
    [],
  );
  const back = () => {
    const prev = trail[trail.length - 1];
    if (!prev) return;
    setTrail((tr) => tr.slice(0, -1));
    go(prev, true);
  };

  // Fetch what the open tab needs, for the current word.
  useEffect(() => {
    if (!word) return;
    const ctl = new AbortController();
    const s = ctl.signal;
    const w = enc(word);
    setBusy(true);
    setErr(null);
    setDidYouMean([]);
    (async () => {
      try {
        if (isPattern(word)) {
          const re = patternRe(word);
          const r = (await getJson<DmWord[]>(`${DM}/words?sp=${enc(word.toLowerCase())}&md=f&max=1000`, { signal: s })).filter((x) => re.test(x.word));
          setLists((l) => ({ ...l, [`pat:${word}`]: r }));
          if (!r.length) setErr("none");
          return;
        }
        if (tab === "def") {
          const d = await lookupDef(word, s);
          setDef(d);
          if (!d) {
            setErr("none");
            // Sounds-like catches misspellings (recieve -> receive); /sug adds prefix completions.
            const [sl, sg] = await Promise.all([
              getJson<DmWord[]>(`${DM}/words?sl=${w}&md=f&max=8`, { signal: s }).catch(() => [] as DmWord[]),
              getJson<DmWord[]>(`${DM}/sug?s=${w}&max=6`, { signal: s }).catch(() => [] as DmWord[]),
            ]);
            const seen = new Set([word.toLowerCase()]);
            const picks = [...sl.filter((x) => freq(x) >= 0.5), ...sg].map((x) => x.word).filter((x) => !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase()));
            setDidYouMean(picks.slice(0, 6));
          }
        } else {
          const urls: Record<Tab, [string, string][]> = {
            def: [],
            syn: [
              ["ml", `${DM}/words?ml=${w}&md=pf&max=150`],
              ["ant", `${DM}/words?rel_ant=${w}&md=pf&max=60`],
            ],
            rhyme: [
              ["rhy", `${DM}/words?rel_rhy=${w}&md=sf&max=500`],
              ["nry", `${DM}/words?rel_nry=${w}&md=sf&max=150`],
            ],
            rel: [
              ["jjb", `${DM}/words?rel_jjb=${w}&md=f&max=40`],
              ["jja", `${DM}/words?rel_jja=${w}&md=f&max=40`],
              ["trg", `${DM}/words?rel_trg=${w}&md=f&max=40`],
              ["bga", `${DM}/words?rel_bga=${w}&md=f&max=40`],
              ["sl", `${DM}/words?sl=${w}&md=f&max=30`],
            ],
          };
          const got = await Promise.all(urls[tab].map(([k, u]) => getJson<DmWord[]>(u, { signal: s }).then((r) => [`${k}:${word}`, r] as const)));
          setLists((l) => ({ ...l, ...Object.fromEntries(got) }));
        }
      } catch (e) {
        const k = netKind(e);
        if (k !== "abort") setErr(k);
      } finally {
        if (!s.aborted) setBusy(false);
      }
    })();
    return () => ctl.abort();
  }, [word, tab, nonce]);

  // Suggestions while typing (Datamuse /sug, after 2 letters, debounced).
  useEffect(() => {
    const v = q.trim();
    if (!sugOpen || v.length < 2 || isPattern(v) || v === word) {
      setSugs([]);
      return;
    }
    const ctl = new AbortController();
    const id = setTimeout(() => {
      getJson<DmWord[]>(`${DM}/sug?s=${enc(v)}&max=7`, { signal: ctl.signal })
        .then((r) => {
          setSugs(r.map((x) => x.word));
          setSugIdx(-1);
        })
        .catch(() => setSugs([]));
    }, 250);
    return () => {
      clearTimeout(id);
      ctl.abort();
    };
  }, [q, sugOpen, word]);

  // "/" focuses the search, Alt+Left goes back.
  useEffect(() => {
    const on = (e: globalThis.KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el.closest("input, textarea, [contenteditable='true']");
      if (e.key === "/" && !typing && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      } else if (e.altKey && e.key === "ArrowLeft" && !typing) {
        e.preventDefault();
        back();
      }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  });

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" && sugs.length) {
      e.preventDefault();
      setSugIdx((i) => (i + 1) % sugs.length);
    } else if (e.key === "ArrowUp" && sugs.length) {
      e.preventDefault();
      setSugIdx((i) => (i <= 0 ? sugs.length - 1 : i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(sugIdx >= 0 && sugs[sugIdx] ? sugs[sugIdx] : q);
    } else if (e.key === "Escape") {
      if (sugOpen && sugs.length) setSugOpen(false);
      else setQ("");
    }
  };

  const L = (k: string) => lists[`${k}:${word}`] ?? [];
  const keep = (xs: DmWord[]) => (common ? xs.filter((x) => freq(x) >= 1) : xs);
  const pattern = isPattern(word);

  const errText = (k: NetErrorKind | "none") =>
    k === "none" ? fmt(pattern ? t.noPattern : tab === "def" ? t.notFound : t.noResults, { word }) : k === "offline" ? t.offline : k === "ratelimit" ? t.rateLimited : fmt(t.serviceError, { service: tab === "def" && !pattern ? "dictionaryapi.dev" : "Datamuse" });

  /* ------------------------------------------------------------ tab bodies */

  const defText = useMemo(() => {
    if (!def) return "";
    if (def.source === "wordnet") return [def.word, ...def.senses.map((s, i) => `${i + 1}. (${s.pos}) ${s.text}`)].join("\n");
    const e = def.entries;
    const head = `${e[0].word}${e[0].phonetic ? ` ${e[0].phonetic}` : ""}`;
    const body = e.flatMap((en) => en.meanings.flatMap((m) => [`\n${m.partOfSpeech}`, ...m.definitions.map((d, i) => `${i + 1}. ${d.definition}${d.example ? `\n   "${d.example}"` : ""}`)]));
    return [head, ...body].join("\n");
  }, [def]);

  function DefinitionView() {
    if (!def) return null;
    if (def.source === "wordnet")
      return (
        <div className="space-y-4">
          {wordHead(def.word, def.ipa, [])}
          <ol className="list-decimal space-y-2 ps-5 text-[15px] leading-6 text-text-primary">
            {def.senses.map((s, i) => (
              <li key={i}>
                <Badge size="xs" className="me-2">{s.pos}</Badge>
                {s.text}
              </li>
            ))}
          </ol>
          <p className="text-xs text-text-tertiary">{t.sourceWordnet}</p>
        </div>
      );
    const e = def.entries;
    const audios = [...new Map(e.flatMap((en) => en.phonetics).filter((p) => p.audio).map((p) => [p.audio!, p.audio!])).values()];
    const ipa = e[0].phonetic || e.flatMap((en) => en.phonetics).find((p) => p.text)?.text;
    const sources = [...new Set(e.flatMap((en) => en.sourceUrls ?? []))];
    const lic = e[0].license;
    return (
      <div className="space-y-5">
        {wordHead(e[0].word, ipa, audios)}
        {e.flatMap((en, ei) =>
          en.meanings.map((m, mi) => (
            <section key={`${ei}-${mi}`} className="space-y-2">
              <h3 className="text-sm font-semibold italic text-brand-primary">{m.partOfSpeech}</h3>
              <ol className="list-decimal space-y-3 ps-5 text-[15px] leading-6 text-text-primary marker:text-text-tertiary">
                {m.definitions.map((d, i) => (
                  <li key={i} className="space-y-1.5">
                    <p>{d.definition}</p>
                    {d.example && <p className="text-text-secondary italic">&ldquo;{d.example}&rdquo;</p>}
                    {(d.synonyms.length > 0 || d.antonyms.length > 0) && (
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        {d.synonyms.length > 0 && <span className="text-text-tertiary">{t.similar}</span>}
                        <WordChips words={d.synonyms.slice(0, 8)} onPick={go} label={t.similar} />
                        {d.antonyms.length > 0 && <span className="text-text-tertiary">{t.opposite}</span>}
                        <WordChips words={d.antonyms.slice(0, 6)} onPick={go} label={t.opposite} />
                      </div>
                    )}
                  </li>
                ))}
              </ol>
              {(m.synonyms.length > 0 || m.antonyms.length > 0) && (
                <div className="space-y-2 rounded-xl bg-surface-section p-3">
                  {m.synonyms.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="text-text-tertiary">{t.synonyms}</span>
                      <WordChips words={m.synonyms.slice(0, 16)} onPick={go} label={t.synonyms} />
                    </div>
                  )}
                  {m.antonyms.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="text-text-tertiary">{t.antonyms}</span>
                      <WordChips words={m.antonyms.slice(0, 12)} onPick={go} label={t.antonyms} />
                    </div>
                  )}
                </div>
              )}
            </section>
          )),
        )}
        <p className="text-xs text-text-tertiary">
          {t.sourceWiktionary}{" "}
          {sources.slice(0, 2).map((u) => (
            <a key={u} href={u} target="_blank" rel="noopener noreferrer" className="me-2 underline hover:text-text-secondary" dir="ltr">
              {u.replace(/^https?:\/\//, "")}
            </a>
          ))}
          {lic && (
            <a href={lic.url} target="_blank" rel="noopener noreferrer" className="underline hover:text-text-secondary">
              {lic.name}
            </a>
          )}
        </p>
      </div>
    );
  }

  function wordHead(w: string, ipa: string | undefined, audios: string[]) {
    const say = () => {
      try {
        const u = new SpeechSynthesisUtterance(w);
        u.lang = "en-US";
        speechSynthesis.cancel();
        speechSynthesis.speak(u);
      } catch {}
    };
    return (
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[28px] font-semibold leading-9 tracking-tight text-text-primary [overflow-wrap:anywhere] sm:text-[34px] sm:leading-10" dir="ltr">
            {w}
          </h2>
          {ipa && (
            <p className="font-mono text-[15px] text-text-secondary" dir="ltr">
              {ipa}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {audios.slice(0, 3).map((a) => (
            <Button key={a} size="sm" variant="secondary" className="gap-1.5" onClick={() => void new Audio(a).play().catch(say)}>
              <Volume2 size={15} aria-hidden="true" />
              {audioLabel(a) ? fmt(t.playAccent, { accent: audioLabel(a) }) : t.play}
            </Button>
          ))}
          {!audios.length && "speechSynthesis" in globalThis && (
            <Button size="sm" variant="secondary" className="gap-1.5" onClick={say}>
              <Volume2 size={15} aria-hidden="true" />
              {t.sayIt}
            </Button>
          )}
          <CopyButton text={defText} c={c} />
        </div>
      </div>
    );
  }

  function ThesaurusView() {
    const ml = L("ml");
    const ant = L("ant");
    const syn = ml.filter((x) => x.tags?.includes("syn"));
    const like = ml.filter((x) => !x.tags?.includes("syn"));
    const groups = (xs: DmWord[]) => {
      const g = new Map<string, string[]>();
      for (const x of xs) {
        const p = POS[x.tags?.find((tg) => tg in POS) ?? "u"];
        g.set(p, [...(g.get(p) ?? []), x.word]);
      }
      return [...g.entries()];
    };
    const all = [...syn, ...like].map((x) => x.word);
    if (!ml.length && !ant.length && !busy) return <EmptyState compact title={fmt(t.noResults, { word })} />;
    return (
      <div className="space-y-5">
        {syn.length > 0 && (
          <Section title={t.synonyms} count={syn.length} actions={<CopyButton text={all.join(", ")} c={c} />}>
            <div className="space-y-3">
              {groups(syn).map(([p, ws]) => (
                <div key={p} className="space-y-1.5">
                  <div className="text-xs italic text-text-tertiary">{p}</div>
                  <WordChips words={ws} onPick={go} label={`${t.synonyms} ${p}`} />
                </div>
              ))}
            </div>
          </Section>
        )}
        {like.length > 0 && (
          <Section title={t.similarMeaning} count={like.length} actions={!syn.length ? <CopyButton text={all.join(", ")} c={c} /> : undefined}>
            <WordChips words={like.map((x) => x.word)} onPick={go} label={t.similarMeaning} />
          </Section>
        )}
        {ant.length > 0 && (
          <Section title={t.antonyms} count={ant.length} actions={<CopyButton text={ant.map((x) => x.word).join(", ")} c={c} />}>
            <WordChips words={ant.map((x) => x.word)} onPick={go} label={t.antonyms} />
          </Section>
        )}
      </div>
    );
  }

  function RhymeView() {
    const rhy = keep(L("rhy"));
    const nry = keep(L("nry")).slice(0, 60);
    const bySyl = new Map<number, string[]>();
    for (const x of rhy) bySyl.set(x.numSyllables ?? 0, [...(bySyl.get(x.numSyllables ?? 0) ?? []), x.word]);
    const rows = [...bySyl.entries()].sort((a, b) => a[0] - b[0]);
    const txt = [...rows.map(([n, ws]) => `${fmt(t.syllables, { n })}: ${ws.join(", ")}`), nry.length ? `${t.nearRhymes}: ${nry.map((x) => x.word).join(", ")}` : ""].filter(Boolean).join("\n");
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Switch checked={common} onChange={setCommon} label={t.commonOnly} />
          <div className="flex flex-wrap gap-1.5">
            <CopyButton text={txt} c={c} />
            <DownloadButton data={txt} filename={`rhymes-${word}.txt`} type="text/plain" c={c} />
          </div>
        </div>
        {!rhy.length && !nry.length && !busy && <EmptyState compact title={fmt(t.noRhymes, { word })}>{common && L("rhy").length > 0 ? t.tryAllWords : null}</EmptyState>}
        {rows.length > 0 && (
          <Section title={t.perfectRhymes} count={rhy.length}>
            <div className="space-y-3">
              {rows.map(([n, ws]) => (
                <div key={n} className="space-y-1.5">
                  <div className="text-xs text-text-tertiary">{fmt(t.syllables, { n })}</div>
                  <WordChips words={ws} onPick={go} label={fmt(t.syllables, { n })} />
                </div>
              ))}
            </div>
          </Section>
        )}
        {nry.length > 0 && (
          <Section title={t.nearRhymes} count={nry.length}>
            <WordChips words={nry.map((x) => x.word)} onPick={go} label={t.nearRhymes} />
          </Section>
        )}
      </div>
    );
  }

  function RelatedView() {
    const parts: [string, string][] = [
      ["jjb", t.describing],
      ["jja", t.described],
      ["trg", t.associated],
      ["bga", t.follows],
      ["sl", t.soundsLike],
    ];
    const shown = parts.filter(([k]) => L(k).filter((x) => x.word.toLowerCase() !== word.toLowerCase()).length);
    if (!shown.length && !busy) return <EmptyState compact title={fmt(t.noResults, { word })} />;
    return (
      <div className="space-y-5">
        {shown.map(([k, title]) => {
          const ws = L(k).map((x) => x.word).filter((x) => x.toLowerCase() !== word.toLowerCase());
          return (
            <Section key={k} title={fmt(title, { word })} count={ws.length} actions={<CopyButton text={ws.join(", ")} c={c} />}>
              <WordChips words={ws} onPick={go} label={fmt(title, { word })} />
            </Section>
          );
        })}
      </div>
    );
  }

  function PatternView() {
    const all = lists[`pat:${word}`] ?? [];
    const xs = keep(all);
    const txt = xs.map((x) => x.word).join("\n");
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-text-secondary" aria-live="polite">
            {fmt(t.patternCount, { n: xs.length.toLocaleString(), pattern: word })}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Switch checked={common} onChange={setCommon} label={t.commonOnly} />
            <CopyButton text={txt} c={c} />
            <DownloadButton data={txt} filename="words.txt" type="text/plain" c={c} />
          </div>
        </div>
        {!xs.length && all.length > 0 && <EmptyState compact title={t.tryAllWords} />}
        <WordChips words={xs.map((x) => x.word)} onPick={go} label={t.patternTitle} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <form
          role="search"
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            go(q);
          }}
        >
          {trail.length > 0 && (
            <IconButton label={fmt(t.backTo, { word: trail[trail.length - 1] })} variant="secondary" size="lg" type="button" onClick={back}>
              <ArrowLeft className="rtl:-scale-x-100" />
            </IconButton>
          )}
          <div className="relative min-w-0 flex-1 basis-56">
            <label htmlFor="dict-q" className="label">
              {t.wordLabel}
            </label>
            <div className="relative">
              <Search size={16} aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-text-tertiary" />
              <input
                id="dict-q"
                ref={input}
                className="field ps-9"
                value={q}
                placeholder={t.placeholder}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="search"
                dir="auto"
                role="combobox"
                aria-expanded={sugOpen && sugs.length > 0}
                aria-controls="dict-sugs"
                aria-autocomplete="list"
                aria-activedescendant={sugIdx >= 0 ? `dict-sug-${sugIdx}` : undefined}
                onChange={(e) => {
                  setQ(e.target.value);
                  setSugOpen(true);
                }}
                onFocus={() => setSugOpen(true)}
                onBlur={() => setTimeout(() => setSugOpen(false), 150)}
                onKeyDown={onKey}
              />
            </div>
            {sugOpen && sugs.length > 0 && (
              <ul id="dict-sugs" role="listbox" aria-label={t.suggestions} className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-xl border border-border bg-surface-card py-1 shadow-elevated">
                {sugs.map((s, i) => (
                  <li
                    key={s}
                    id={`dict-sug-${i}`}
                    role="option"
                    aria-selected={i === sugIdx}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      go(s);
                    }}
                    className={cn("cursor-pointer px-3 py-2 text-sm text-text-primary", i === sugIdx ? "bg-brand-primary-light/60" : "hover:bg-surface-section")}
                  >
                    {s}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <Button type="submit" variant="primary" className="max-sm:w-full">
            {t.lookUp}
          </Button>
        </form>
        <p className="text-xs text-text-tertiary">{t.hint}</p>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-text-tertiary">{t.wordOfTheDay}</span>
          <button type="button" onClick={() => go(wotd)} className="font-medium text-brand-primary underline-offset-2 hover:underline">
            {wotd}
          </button>
          {recent.length > 0 && (
            <>
              <span className="ms-2 text-text-tertiary">{t.recent}</span>
              <WordChips words={recent.filter((r) => r !== word.toLowerCase()).slice(0, 8)} onPick={go} label={t.recent} />
              <button
                type="button"
                className="text-xs text-text-tertiary underline-offset-2 hover:text-text-secondary hover:underline"
                onClick={() => {
                  setRecent([]);
                  saveLocal(RECENT_KEY, null);
                }}
              >
                {c.clear}
              </button>
            </>
          )}
        </div>
      </div>

      {!pattern && (
        <Segmented
          value={tab}
          onChange={setTab}
          label={t.view}
          options={[
            { value: "def", label: t.tabDefinition },
            { value: "syn", label: t.tabThesaurus },
            { value: "rhyme", label: t.tabRhymes },
            { value: "rel", label: t.tabRelated },
          ]}
        />
      )}

      <div className="panel relative min-h-48" aria-live="polite" aria-busy={busy}>
        {busy && (
          <div className="absolute inset-0 z-10 grid place-items-center rounded-2xl bg-surface-card/70">
            <Spinner label={c.processing} />
          </div>
        )}
        {err && err !== "abort" ? (
          err === "none" ? (
            <EmptyState bare icon={<BookOpen size={20} aria-hidden="true" />} title={errText(err)}>
              {didYouMean.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                  <span>{t.didYouMean}</span>
                  <WordChips words={didYouMean} onPick={go} label={t.didYouMean} />
                </div>
              )}
            </EmptyState>
          ) : err === "offline" ? (
            <EmptyState bare icon={<WifiOff size={20} aria-hidden="true" />} title={errText(err)} />
          ) : (
            <div className="space-y-3">
              <ErrorText msg={errText(err)} variant="panel" />
              <Button size="sm" variant="secondary" onClick={() => setNonce((n) => n + 1)}>
                {c.tryAgain}
              </Button>
            </div>
          )
        ) : pattern ? (
          PatternView()
        ) : tab === "def" ? (
          DefinitionView()
        ) : tab === "syn" ? (
          ThesaurusView()
        ) : tab === "rhyme" ? (
          RhymeView()
        ) : (
          RelatedView()
        )}
      </div>
      <p className="text-xs text-text-tertiary">{t.privacy}</p>
    </div>
  );
}

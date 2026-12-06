"use client";
// Typing speed test shared by typing-test and the Hindi / Urdu / Bangla pages. Timed, word-count and
// passage (exam style) tests; live speed; a result screen with a speed chart, mistakes and personal
// bests. Hindi and Bangla can be typed with a built-in InScript keyboard (no install), shown on screen
// with the next key lit up. Words are checked as whole words for joined scripts so letters keep shape.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { RotateCcw, RotateCw } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { CopyButton, Segmented, Stat, Stats, fmt, type ToolProps } from "../kit";
import { useStoredSettings } from "../_pdf-3/settings";
import { Group, SettingsPanel, Toggle } from "../_pdf-3/ui";
import { LANGS, LANG_IDS, type LangId } from "./data";
import { INSCRIPT, keyFor, LATIN, ROWS, type KeyMap } from "./inscript";
import { consistency, cps, makeWords, norm, passage, rng, score, type Score } from "./engine";

type Mode = "time" | "words" | "passage";
type Settings = {
  lang: LangId;
  kb: "own" | "inscript";
  mode: Mode;
  time: string;
  count: string;
  passage: string;
  punct: boolean;
  numbers: boolean;
  back: boolean;
  live: boolean;
  showKb: boolean;
  size: "s" | "m" | "l";
  unit: "std" | "words";
};
const TIMES = ["15", "30", "60", "120", "300"];
const COUNTS = ["10", "25", "50", "100"];
const SIZE = { s: "text-xl", m: "text-2xl", l: "text-3xl" };
type Result = Score & { ms: number; cons: number; wpmSec: number[]; rawSec: number[]; errSec: number[]; pb: boolean; prevBest: number | null };
type Hist = { d: number; lang: LangId; test: string; wpm: number; raw: number; acc: number };
const HKEY = "nifkit:typing:history";

function loadHist(): Hist[] {
  try {
    return JSON.parse(localStorage.getItem(HKEY) ?? "[]") as Hist[];
  } catch {
    return [];
  }
}

export default function TypingTest({ t, c, preset }: ToolProps & { preset?: LangId }) {
  const [s, set, reset, changed] = useStoredSettings<Settings>(preset ? `typing-test-${preset}` : "typing-test", {
    lang: preset ?? "en",
    kb: "own",
    mode: preset && preset !== "en" ? "passage" : "time",
    time: "60",
    count: "25",
    passage: "random",
    punct: false,
    numbers: false,
    back: true,
    live: true,
    showKb: true,
    size: "m",
    unit: "std",
  });
  const L = LANGS[s.lang];
  const map: KeyMap | undefined = L.inscript && s.kb === "inscript" ? INSCRIPT[s.lang] : undefined;
  const testId = `${s.lang}|${s.mode}|${s.mode === "time" ? s.time : s.mode === "words" ? s.count : s.passage}|${s.punct ? "p" : ""}${s.numbers ? "n" : ""}`;

  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e9));
  const [words, setWords] = useState<string[]>([]);
  const [typed, setTyped] = useState<string[]>([]);
  const [cur, setCur] = useState("");
  const [start, setStart] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [hist, setHist] = useState<Hist[]>([]);
  const [focused, setFocused] = useState(false);
  const keys = useRef({ total: 0, wrong: 0 });
  const perSec = useRef<{ raw: number[]; err: number[]; wpm: number[] }>({ raw: [], err: [], wpm: [] });
  const secKeys = useRef({ raw: 0, err: 0 });
  const rand = useRef(rng(seed));
  const comp = useRef<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const live = useRef({ words, typed, cur, start });
  live.current = { words, typed, cur, start };

  useEffect(() => setHist(loadHist()), []);

  // New test whenever the test kind or seed changes.
  const build = useCallback(
    (sd: number) => {
      rand.current = rng(sd);
      const opts = { punct: s.punct, numbers: s.numbers };
      let w: string[];
      if (s.mode === "passage") w = passage(s.lang, s.passage === "random" ? Math.floor(rand.current() * 100) : +s.passage);
      else w = makeWords(s.lang, s.mode === "words" ? +s.count : 80, opts, rand.current);
      setWords(w);
      setTyped([]);
      setCur("");
      setStart(null);
      setResult(null);
      keys.current = { total: 0, wrong: 0 };
      perSec.current = { raw: [], err: [], wpm: [] };
      secKeys.current = { raw: 0, err: 0 };
      comp.current = null;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [testId],
  );
  useEffect(() => build(seed), [build, seed]);

  const focus = () => input.current?.focus({ preventScroll: true });
  const restart = (same = false) => {
    if (same) build(seed);
    else setSeed(Math.floor(Math.random() * 1e9));
    requestAnimationFrame(focus);
  };

  const elapsed = start ? (result ? result.ms : now - start) : 0;
  const limit = s.mode === "time" ? +s.time * 1000 : Infinity;

  const finish = useCallback(
    (endTyped: string[], endCur: string, at: number) => {
      const { words: w, start: st } = live.current;
      if (st === null) return;
      const ms = Math.min(at - st, limit);
      const sc = score(w, endTyped, endCur, ms, keys.current, s.unit === "words");
      const ps = perSec.current;
      // Last partial second.
      const frac = (ms % 1000) / 1000;
      if (frac > 0.2) {
        ps.raw.push((secKeys.current.raw / 5) * (60 / frac));
        ps.err.push(secKeys.current.err);
        ps.wpm.push(sc.wpm);
      }
      const test = testId;
      const h = loadHist();
      const same = h.filter((x) => x.test === test);
      const prevBest = same.length ? Math.max(...same.map((x) => x.wpm)) : null;
      const pb = sc.acc >= 75 && ms >= 5000 && (prevBest === null || sc.wpm > prevBest);
      if (ms >= 5000) {
        const next = [{ d: Date.now(), lang: s.lang, test, wpm: Math.round(sc.wpm), raw: Math.round(sc.raw), acc: Math.round(sc.acc) }, ...h].slice(0, 100);
        try {
          localStorage.setItem(HKEY, JSON.stringify(next));
        } catch {}
        setHist(next);
      }
      setResult({ ...sc, ms, cons: consistency(ps.raw), wpmSec: ps.wpm, rawSec: ps.raw, errSec: ps.err, pb: pb && prevBest !== null, prevBest });
    },
    [limit, s.unit, s.lang, testId],
  );

  // Clock: per-second samples, time limit, more words for timed tests.
  useEffect(() => {
    if (start === null || result) return;
    let sec = 0;
    const id = setInterval(() => {
      const at = Date.now();
      setNow(at);
      const el = at - start;
      while ((sec + 1) * 1000 <= Math.min(el, limit)) {
        sec++;
        const { words: w, typed: ty, cur: cu } = live.current;
        perSec.current.raw.push((secKeys.current.raw / 5) * 60);
        perSec.current.err.push(secKeys.current.err);
        perSec.current.wpm.push(score(w, ty, cu, sec * 1000, keys.current, s.unit === "words").wpm);
        secKeys.current = { raw: 0, err: 0 };
      }
      if (el >= limit) finish(live.current.typed, live.current.cur, start + limit);
    }, 100);
    return () => clearInterval(id);
  }, [start, result, limit, finish, s.unit]);

  useEffect(() => {
    if (s.mode === "time" && words.length && typed.length > words.length - 30) setWords((w) => [...w, ...makeWords(s.lang, 50, { punct: s.punct, numbers: s.numbers }, rand.current, w[w.length - 1])]);
  }, [typed.length, words.length, s.mode, s.lang, s.punct, s.numbers]);

  /** Count new characters as keystrokes, right or wrong against the word being typed. */
  const countKeys = (before: string, after: string) => {
    if (!after.startsWith(before)) return;
    const target = cps(live.current.words[live.current.typed.length] ?? "");
    const add = cps(after.slice(before.length));
    const base = cps(before).length;
    add.forEach((ch, i) => {
      keys.current.total++;
      secKeys.current.raw++;
      if (target[base + i] !== ch) {
        keys.current.wrong++;
        secKeys.current.err++;
      }
    });
  };

  const begin = () => {
    if (live.current.start === null) {
      const at = Date.now();
      setStart(at);
      setNow(at);
    }
  };

  const update = (next: string) => {
    const w = live.current.words;
    const ty = live.current.typed;
    setCur(next);
    // The last word finishes the test as soon as it is right, no space needed.
    if (s.mode !== "time" && ty.length === w.length - 1 && next === w[w.length - 1]) finish(ty, next, Date.now());
  };

  const commit = () => {
    const { cur: cu, typed: ty, words: w } = live.current;
    if (!cu) return;
    const target = w[ty.length] ?? "";
    // The space counts as a keystroke; it is wrong when letters are missing.
    keys.current.total++;
    secKeys.current.raw++;
    if (cu !== target) {
      keys.current.wrong++;
      secKeys.current.err++;
    }
    const nt = [...ty, cu];
    setTyped(nt);
    setCur("");
    if (s.mode !== "time" && nt.length >= w.length) finish(nt, "", Date.now());
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      return restart();
    }
    if (result) {
      if (e.key === "Enter") {
        e.preventDefault();
        restart();
      }
      return;
    }
    const composing = e.nativeEvent.isComposing || e.keyCode === 229;
    if (!composing && (e.key === " " || e.code === "Space")) {
      e.preventDefault();
      return commit();
    }
    if (e.key === "Backspace" && !cur && s.back && typed.length) {
      const last = typed.length - 1;
      if (typed[last] !== words[last]) {
        e.preventDefault();
        setTyped(typed.slice(0, last));
        setCur(typed[last]);
      }
      return;
    }
    if (map && !e.ctrlKey && !e.metaKey && !e.altKey && map[e.code]) {
      e.preventDefault();
      const out = norm(s.lang, map[e.code][e.shiftKey ? 1 : 0]);
      if (!out) return;
      begin();
      const next = norm(s.lang, cur + out);
      countKeys(cur, next);
      update(next);
    }
  };

  const onChange = (raw: string) => {
    if (result) return;
    const v = norm(s.lang, raw);
    if (comp.current !== null) {
      setCur(v);
      return;
    }
    begin();
    const before = live.current.cur;
    const sp = v.search(/\s/);
    if (sp >= 0) {
      const word = v.slice(0, sp);
      countKeys(before, word);
      live.current.cur = word;
      if (word) commit();
      else setCur("");
      return;
    }
    countKeys(before, v);
    live.current.cur = v;
    update(v);
  };

  // Keep the current word on the second visible line.
  const box = useRef<HTMLDivElement>(null);
  const curEl = useRef<HTMLSpanElement>(null);
  const [shift, setShift] = useState(0);
  const [lineH, setLineH] = useState(0);
  useLayoutEffect(() => {
    const el = curEl.current;
    if (!el) return setShift(0);
    // Line height from the real word box: Urdu and Bangla fonts are taller than the CSS line-height.
    const h = el.offsetHeight;
    setLineH(h);
    setShift(Math.max(0, el.offsetTop - h));
  }, [typed.length, words, s.size, s.lang]);

  const live2 = useMemo(() => (start && !result && elapsed > 900 ? score(words, typed, cur, elapsed, keys.current, s.unit === "words") : null), [start, result, elapsed, words, typed, cur, s.unit]);
  const best = useMemo(() => {
    const same = hist.filter((h) => h.test === testId);
    return same.length ? Math.max(...same.map((h) => h.wpm)) : null;
  }, [hist, testId]);

  const target = words[typed.length] ?? "";
  const nextKey = map && !result ? (cur && !target.startsWith(cur) ? { code: "Backspace", shift: false } : cur === target ? { code: "Space", shift: false } : keyFor(map, target.slice(cur.length))) : null;
  const progress = s.mode === "time" ? `${Math.max(0, Math.ceil((limit - elapsed) / 1000))}` : `${typed.length}/${words.length}`;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        {/* Test picker */}
        <div className="flex flex-wrap items-center gap-2 [&>*]:max-w-full">
          <Segmented
            label={t.testType}
            value={s.mode}
            onChange={(v) => set({ mode: v })}
            options={[
              { value: "time", label: t.modeTime },
              { value: "words", label: t.modeWords },
              { value: "passage", label: t.modePassage },
            ]}
          />
          {s.mode === "time" && <Segmented label={t.seconds} value={s.time} onChange={(v) => set({ time: v })} options={TIMES.map((v) => ({ value: v, label: +v >= 60 ? fmt(t.minShort, { n: +v / 60 }) : fmt(t.secShort, { n: v }) }))} />}
          {s.mode === "words" && <Segmented label={t.modeWords} value={s.count} onChange={(v) => set({ count: v })} options={COUNTS.map((v) => ({ value: v, label: v }))} />}
          {s.mode === "passage" && (
            <Segmented
              label={t.modePassage}
              value={s.passage}
              onChange={(v) => set({ passage: v })}
              options={[{ value: "random", label: t.random }, ...L.passages.map((_, i) => ({ value: String(i), label: String(i + 1) }))]}
            />
          )}
        </div>

        {result ? (
          <Results r={result} t={t} c={c} words={words} lang={s.lang} unit={s.unit} best={best} onNext={() => restart()} onRepeat={() => restart(true)} />
        ) : (
          <section aria-label={t.test} className="panel space-y-3">
            <div className="flex items-center justify-between gap-3 text-sm" aria-live="off">
              <div className="flex items-baseline gap-4 tabular-nums">
                <span className="text-2xl font-bold text-brand-primary">{progress}</span>
                {s.live && (
                  <>
                    <span className="text-text-secondary">
                      <b className="text-text-primary">{live2 ? Math.round(live2.wpm) : "-"}</b> {s.unit === "words" ? t.wpmWords : t.wpm}
                    </span>
                    <span className="text-text-secondary">
                      <b className="text-text-primary">{live2 ? `${Math.round(live2.acc)}%` : "-"}</b> {t.accuracy}
                    </span>
                  </>
                )}
              </div>
              {best !== null && <span className="text-xs text-text-tertiary">{fmt(t.bestShort, { n: best })}</span>}
            </div>

            {/* Text */}
            <div
              ref={box}
              dir={L.dir}
              lang={s.lang}
              onClick={focus}
              className={cn("relative cursor-text overflow-hidden leading-[1.7] select-none", SIZE[s.size])}
              style={{ height: lineH ? lineH * 3 : "calc(3 * 1.7em)" }}
            >
              <div className="flex flex-wrap transition-transform duration-150" style={{ transform: `translateY(-${shift}px)` }}>
                {words.map((w, i) => (
                  <Word key={i} ref={i === typed.length ? curEl : undefined} target={w} typed={i < typed.length ? typed[i] : i === typed.length ? cur : null} state={i < typed.length ? "done" : i === typed.length ? "current" : "todo"} perLetter={L.perLetter} caret={focused} />
                ))}
              </div>
              {!focused && !start && (
                <div className="absolute inset-0 flex items-center justify-center bg-surface-card/70 text-base font-medium text-text-secondary backdrop-blur-[2px]">{t.clickToStart}</div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <input
                ref={input}
                value={cur}
                dir={L.dir}
                lang={s.lang}
                autoFocus
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                aria-label={t.typeHere}
                placeholder={start ? "" : t.typeHere}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                onKeyDown={onKeyDown}
                onChange={(e) => onChange(e.target.value)}
                onCompositionStart={() => (comp.current = cur)}
                onCompositionEnd={(e) => {
                  // Count the composed text once, against what was there before composing.
                  live.current.cur = comp.current ?? "";
                  comp.current = null;
                  onChange(e.currentTarget.value);
                }}
                className={cn(
                  "h-12 min-w-0 flex-1 rounded-xl border bg-surface-card px-4 text-lg text-text-primary outline-none transition-colors placeholder:text-text-tertiary focus:border-brand-primary",
                  cur && !target.startsWith(cur) ? "border-semantic-error bg-semantic-error-muted" : "border-border",
                )}
              />
              <IconButton label={t.restart} onClick={() => restart()}>
                <RotateCcw size={18} />
              </IconButton>
            </div>
            <p className="text-xs text-text-tertiary">{map ? t.inscriptHint : t.keysHint}</p>
          </section>
        )}

        {map && s.showKb && !result && <Keyboard map={map} next={nextKey} lang={s.lang} t={t} />}

        {hist.length > 0 && <History hist={hist} t={t} onClear={() => { try { localStorage.removeItem(HKEY); } catch {} setHist([]); }} />}
      </div>

      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.testGroup}>
          <Select label={t.language} value={s.lang} onChange={(v) => set({ lang: v as LangId })} options={LANG_IDS.map((id) => ({ value: id, label: LANGS[id].label }))} />
          {L.inscript && (
            <div className="space-y-1.5">
              <span className="label">{t.keyboard}</span>
              <Segmented
                label={t.keyboard}
                value={s.kb}
                onChange={(v) => set({ kb: v })}
                options={[
                  { value: "own", label: t.kbOwn },
                  { value: "inscript", label: t.kbInscript },
                ]}
              />
              <p className="text-xs text-text-tertiary">{s.kb === "inscript" ? t.kbInscriptHint : t.kbOwnHint}</p>
            </div>
          )}
          {s.mode !== "passage" && <Toggle label={t.punct} hint={t.punctHint} v={s.punct} set={(v) => set({ punct: v })} />}
          {s.mode !== "passage" && s.lang === "en" && <Toggle label={t.numbers} v={s.numbers} set={(v) => set({ numbers: v })} />}
        </Group>
        <Group title={t.whileTyping}>
          <Toggle label={t.back} hint={t.backHint} v={s.back} set={(v) => set({ back: v })} />
          <Toggle label={t.liveStats} v={s.live} set={(v) => set({ live: v })} />
          {map && <Toggle label={t.showKb} v={s.showKb} set={(v) => set({ showKb: v })} />}
        </Group>
        <Group title={t.displayGroup}>
          <div className="space-y-1.5">
            <span className="label">{t.textSize}</span>
            <Segmented
              label={t.textSize}
              value={s.size}
              onChange={(v) => set({ size: v })}
              options={[
                { value: "s", label: "A" },
                { value: "m", label: "A+" },
                { value: "l", label: "A++" },
              ]}
            />
          </div>
          <Select
            label={t.speedUnit}
            value={s.unit}
            onChange={(v) => set({ unit: v as Settings["unit"] })}
            options={[
              { value: "std", label: t.unitStd, description: t.unitStdHint },
              { value: "words", label: t.unitWords, description: t.unitWordsHint },
            ]}
          />
        </Group>
      </SettingsPanel>
    </div>
  );
}

/** One word of the test text. Latin is coloured letter by letter; joined scripts as a whole word. */
function Word({ target, typed, state, perLetter, caret, ref }: { target: string; typed: string | null; state: "done" | "current" | "todo"; perLetter: boolean; caret: boolean; ref?: React.Ref<HTMLSpanElement> }) {
  const wrong = state === "done" && typed !== target;
  if (!perLetter) {
    const bad = state === "current" && !!typed && !target.startsWith(typed);
    return (
      <span
        ref={ref}
        title={wrong ? (typed ?? "") : undefined}
        className={cn(
          "me-[0.45em] rounded-md px-0.5",
          state === "todo" && "text-text-tertiary",
          state === "done" && (wrong ? "text-semantic-error underline decoration-2 underline-offset-[0.3em]" : "text-text-primary"),
          state === "current" && (bad ? "bg-semantic-error-muted text-semantic-error" : "bg-brand-primary-light text-text-primary"),
        )}
      >
        {target}
      </span>
    );
  }
  const a = cps(target),
    b = cps(typed ?? "");
  return (
    <span ref={ref} className={cn("relative me-[0.45em]", wrong && "underline decoration-semantic-error decoration-2 underline-offset-[0.3em]")}>
      {a.map((ch, i) => (
        <span key={i} className={cn("relative", i >= b.length ? "text-text-tertiary" : b[i] === ch ? "text-text-primary" : "text-semantic-error")}>
          {state === "current" && caret && i === b.length && <Caret />}
          {ch}
        </span>
      ))}
      {b.slice(a.length).map((ch, i) => (
        <span key={`x${i}`} className="text-semantic-error/70">
          {ch}
        </span>
      ))}
      {state === "current" && caret && b.length >= a.length && <Caret end />}
    </span>
  );
}

function Caret({ end }: { end?: boolean }) {
  return <span aria-hidden="true" className={cn("pointer-events-none absolute top-[0.2em] bottom-[0.2em] w-[2px] animate-pulse rounded-sm bg-brand-primary", end ? "end-0" : "-start-[1px]")} />;
}

/** Vowel signs and other marks are shown on a dotted circle, as on printed keyboards. */
const mark = (ch: string) => (/^\p{M}/u.test(ch) ? `\u25CC${ch}` : ch);

/** On-screen InScript keyboard with the next key (and Shift) lit up. */
function Keyboard({ map, next, lang, t }: { map: KeyMap; next: { code: string; shift: boolean } | null; lang: LangId; t: Record<string, string> }) {
  const on = (code: string) => next?.code === code;
  const shiftOn = !!next?.shift;
  const indent = ["ms-0", "ms-[3%]", "ms-[6%]", "ms-[9%]"];
  return (
    <section aria-label={t.keyboardMap} className="panel hidden space-y-1.5 sm:block" dir="ltr">
      {ROWS.map((row, r) => (
        <div key={r} className={cn("flex gap-1.5", indent[r])}>
          {row.map((code) => {
            const [n, sh] = map[code] ?? ["", ""];
            return (
              <div key={code} className={cn("relative flex h-12 flex-1 flex-col justify-between rounded-lg border px-1.5 py-1 text-center transition-colors", on(code) ? "border-brand-primary bg-brand-primary text-brand-on-primary" : "border-border bg-surface-section")}>
                <span className={cn("self-end text-[10px] leading-none", on(code) ? "opacity-80" : "text-text-tertiary")}>{LATIN[code][0]}</span>
                <span lang={lang} className={cn("flex items-baseline justify-center gap-1.5 leading-none", on(code) ? "" : "text-text-primary")}>
                  <span className={cn("text-base", on(code) && !shiftOn && "font-bold")}>{mark(n)}</span>
                  <span className={cn("text-xs", on(code) && shiftOn ? "font-bold" : "opacity-60")}>{mark(sh)}</span>
                </span>
              </div>
            );
          })}
        </div>
      ))}
      <div className="flex gap-1.5">
        <div className={cn("flex h-10 w-[22%] items-center justify-center rounded-lg border text-xs", shiftOn ? "border-brand-primary bg-brand-primary text-brand-on-primary" : "border-border bg-surface-section text-text-secondary")}>Shift</div>
        <div className={cn("flex h-10 flex-1 items-center justify-center rounded-lg border text-xs", on("Space") ? "border-brand-primary bg-brand-primary text-brand-on-primary" : "border-border bg-surface-section text-text-secondary")}>{t.space}</div>
        <div className={cn("flex h-10 w-[22%] items-center justify-center rounded-lg border text-xs", on("Backspace") ? "border-semantic-error bg-semantic-error text-white" : "border-border bg-surface-section text-text-secondary")}>{t.backspace}</div>
      </div>
    </section>
  );
}

function Results({ r, t, c, words, lang, unit, best, onNext, onRepeat }: { r: Result; t: Record<string, string>; c: Record<string, string>; words: string[]; lang: LangId; unit: string; best: number | null; onNext: () => void; onRepeat: () => void }) {
  const next = useRef<HTMLButtonElement>(null);
  useEffect(() => next.current?.focus({ preventScroll: true }), []);
  // A typist is usually mid-word when time runs out: the Space or Enter that follows would press the focused
  // "Next test" button and wipe the result before it was seen. Ignore presses for a moment after it appears.
  const shownAt = useRef(0);
  useEffect(() => {
    shownAt.current = Date.now();
  }, []);
  const guard = (fn: () => void) => () => {
    if (Date.now() - shownAt.current > 900) fn();
  };
  const secs = r.ms / 1000;
  const unitLabel = unit === "words" ? t.wpmWords : t.wpm;
  const summary = fmt(t.shareText, { wpm: Math.round(r.wpm), acc: Math.round(r.acc), lang: LANGS[lang].label, time: secs.toFixed(0) });
  return (
    <section aria-label={t.results} className="panel space-y-5" aria-live="polite">
      <div className="flex flex-wrap items-end gap-x-10 gap-y-3">
        <div>
          <div className="text-sm text-text-secondary">{unitLabel}</div>
          <div className="text-6xl font-bold tabular-nums text-brand-primary">{Math.round(r.wpm)}</div>
        </div>
        <div>
          <div className="text-sm text-text-secondary">{t.accuracy}</div>
          <div className="text-6xl font-bold tabular-nums text-text-primary">{Math.round(r.acc)}%</div>
        </div>
        <div className="pb-2 text-sm">
          {r.pb ? (
            <span className="rounded-full bg-semantic-success-muted px-3 py-1 font-semibold text-semantic-success-muted-foreground">{fmt(t.newBest, { n: r.prevBest ?? 0 })}</span>
          ) : best !== null ? (
            <span className="text-text-tertiary">{fmt(t.bestShort, { n: best })}</span>
          ) : null}
        </div>
      </div>
      <Chart wpm={r.wpmSec} raw={r.rawSec} err={r.errSec} t={t} />
      <Stats className="lg:grid-cols-4">
        <Stat label={t.raw} value={Math.round(r.raw)} hint={t.rawHint} />
        <Stat label={t.characters} value={<span dir="ltr">{`${r.chars.correct}/${r.chars.incorrect}/${r.chars.extra}/${r.chars.missed}`}</span>} hint={t.charactersHint} />
        <Stat label={t.consistency} value={`${Math.round(r.cons)}%`} />
        <Stat label={t.time} value={`${secs.toFixed(1)}s`} hint={fmt(t.wordsTyped, { right: r.wordsRight, wrong: r.wordsWrong })} />
      </Stats>
      {r.wrong.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-text-primary">{t.mistakes}</h3>
          <ul className="flex flex-wrap gap-2" lang={lang} dir={LANGS[lang].dir}>
            {r.wrong.slice(0, 30).map((m, i) => (
              <li key={i} className="rounded-lg border border-border bg-surface-section px-2.5 py-1 text-sm">
                <span className="text-text-primary">{m.target}</span>
                <span className="mx-1.5 text-text-tertiary">←</span>
                <span className="text-semantic-error line-through">{m.typed}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button ref={next} type="button" variant="primary" onClick={guard(onNext)}>
          {t.nextTest}
        </Button>
        <Button type="button" variant="secondary" className="gap-1.5" onClick={guard(onRepeat)}>
          <RotateCw size={15} aria-hidden="true" />
          {t.repeat}
        </Button>
        <CopyButton text={summary} c={c} />
        <span className="text-xs text-text-tertiary">{fmt(t.enterHint, { n: words.length })}</span>
      </div>
    </section>
  );
}

/** Speed over time: net speed (brand), raw speed (grey) and seconds with mistakes (red marks). */
function Chart({ wpm, raw, err, t }: { wpm: number[]; raw: number[]; err: number[]; t: Record<string, string> }) {
  if (wpm.length < 2) return null;
  const W = 600,
    H = 160,
    P = 28;
  const top = Math.max(20, Math.ceil(Math.max(...wpm, ...raw) / 20) * 20);
  const x = (i: number) => P + (i / (wpm.length - 1)) * (W - P - 8);
  const y = (v: number) => H - 20 - (Math.min(v, top) / top) * (H - 46);
  const line = (a: number[]) => a.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  const ticks = [0, top / 2, top];
  return (
    <figure className="space-y-1">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={t.chart} style={{ direction: "ltr" }}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={P} x2={W - 8} y1={y(v)} y2={y(v)} className="stroke-border" strokeDasharray="3 4" />
            <text x={P - 6} y={y(v)} textAnchor="end" dominantBaseline="central" fontSize="10" className="fill-text-tertiary">
              {v}
            </text>
          </g>
        ))}
        <path d={line(raw)} fill="none" className="stroke-text-tertiary" strokeWidth="1.5" strokeLinejoin="round" />
        <path d={line(wpm)} fill="none" className="stroke-brand-primary" strokeWidth="2.5" strokeLinejoin="round" />
        {err.map((e, i) => (e > 0 && i < wpm.length ? <text key={i} x={x(i)} y={11} textAnchor="middle" fontSize="11" fontWeight="700" className="fill-semantic-error">×</text> : null))}
        <text x={W - 8} y={H - 4} textAnchor="end" fontSize="10" className="fill-text-tertiary">
          {wpm.length}s
        </text>
      </svg>
      <figcaption className="flex flex-wrap gap-4 text-xs text-text-secondary">
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded-sm bg-brand-primary" />{t.wpm}</span>
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded-sm bg-text-tertiary" />{t.raw}</span>
        <span className="flex items-center gap-1.5"><span className="font-bold text-semantic-error">×</span>{t.errorsLegend}</span>
      </figcaption>
    </figure>
  );
}

function History({ hist, t, onClear }: { hist: Hist[]; t: Record<string, string>; onClear: () => void }) {
  const fmtDate = (d: number) => new Date(d).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  const testLabel = (id: string) => {
    const [lang, mode, n, flags] = id.split("|");
    const what = mode === "time" ? fmt(t.secShort, { n }) : mode === "words" ? fmt(t.nWords, { n }) : `${t.modePassage} ${n === "random" ? "" : +n + 1}`.trim();
    return `${LANGS[lang as LangId]?.label ?? lang} · ${what}${flags ? " · " + flags.replace("p", t.punctShort).replace("n", " 123") : ""}`;
  };
  return (
    <section aria-label={t.history} className="panel space-y-2">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-text-primary">{t.history}</h2>
        <Button type="button" size="sm" variant="ghost" onClick={onClear}>
          {t.clearHistory}
        </Button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="text-start text-xs text-text-tertiary">
              <th className="py-1 text-start font-medium">{t.when}</th>
              <th className="py-1 text-start font-medium">{t.test}</th>
              <th className="py-1 text-end font-medium">{t.wpm}</th>
              <th className="py-1 text-end font-medium">{t.accuracy}</th>
            </tr>
          </thead>
          <tbody>
            {hist.slice(0, 10).map((h, i) => (
              <tr key={i} className="border-t border-border">
                <td className="py-1.5 text-text-secondary">{fmtDate(h.d)}</td>
                <td className="py-1.5 text-text-secondary">{testLabel(h.test)}</td>
                <td className="py-1.5 text-end font-semibold text-text-primary">{h.wpm}</td>
                <td className="py-1.5 text-end text-text-secondary">{h.acc}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

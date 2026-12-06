"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link as LinkIcon, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { CopyButton, DownloadButton, Segmented, copyText, fmt, useUrlState, type ToolProps } from "./kit";
import { fetchEcb, fetchFx, isStale, type FxData } from "./_finance/fx";
import { POPULAR_CODES, SAMPLE, evaluateSheet, makeMath, type Out, type RatesState } from "./_tk-rc-dev/nlcalc";

const SAVE_KEY = "notepad-calculator:sheet";
const FX_CACHE = "nifkit:fx:v2"; // shared with currency-converter
const LINE = 28; // px, must match leading-7
type MathMod = typeof import("mathjs");

function allCurrencies(): string[] {
  try {
    return (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("currency") ?? [];
  } catch {
    return [];
  }
}
function allZones(): string[] {
  try {
    return (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ?? [];
  } catch {
    return [];
  }
}
const CURRENCY_HINT = /[$€£¥₹₨₩₺₦₱₪]|\bRs\.?\s?\d|\b(dollars?|bucks|euros?|yen)\b|\b[A-Z]{3}\b/;

export default function NotepadCalculator({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const [loaded, setLoaded] = useState(false);
  const [mod, setMod] = useState<MathMod | null>(null);
  const [modErr, setModErr] = useState(false);
  const [fx, setFx] = useState<FxData | null>(null);
  const [ratesState, setRatesState] = useState<RatesState>("none");
  const [dec, setDec] = useState("auto");
  const [now, setNow] = useState(() => new Date());
  const [copied, setCopied] = useState<number | null>(null);
  const [linkDone, setLinkDone] = useState(false);
  const taRef = useRef<HTMLTextAreaElement>(null);

  const fromUrl = useRef<string | null>(null);
  useUrlState({ s: { value: "", set: (v) => (fromUrl.current = v), default: "", maxLen: 4000 } });

  // Restore: a shared link wins, then the last sheet on this device, then the sample.
  useEffect(() => {
    const id = setTimeout(() => {
      if (fromUrl.current) setText(fromUrl.current);
      else
        try {
          const s = localStorage.getItem(SAVE_KEY);
          if (s != null) setText(s);
        } catch {}
      setLoaded(true);
    }, 0);
    import("mathjs").then(setMod, () => setModErr(true));
    const tick = setInterval(() => setNow(new Date()), 30_000);
    return () => {
      clearTimeout(id);
      clearInterval(tick);
    };
  }, []);
  useEffect(() => {
    if (!loaded) return;
    const id = setTimeout(() => {
      try {
        localStorage.setItem(SAVE_KEY, text);
      } catch {}
    }, 400);
    return () => clearTimeout(id);
  }, [text, loaded]);

  // Rates: only when a line looks like money. The request names only the base currency (EUR).
  const wantsRates = useMemo(() => CURRENCY_HINT.test(text), [text]);
  useEffect(() => {
    if (!wantsRates || ratesState !== "none") return;
    setRatesState("loading");
    let cached: FxData = {};
    try {
      cached = JSON.parse(localStorage.getItem(FX_CACHE) ?? "{}") ?? {};
    } catch {}
    if (cached.ecb || cached.fx) setFx(cached);
    if (!isStale(cached.ecb) && !isStale(cached.fx)) return setRatesState("ok");
    const iso = new Set(allCurrencies());
    Promise.allSettled([isStale(cached.ecb) ? fetchEcb() : Promise.resolve(cached.ecb!), isStale(cached.fx) ? fetchFx(iso) : Promise.resolve(cached.fx!)]).then(([e, f]) => {
      const next: FxData = { ...cached };
      if (e.status === "fulfilled") next.ecb = e.value;
      if (f.status === "fulfilled") next.fx = f.value;
      setFx(next);
      setRatesState(next.ecb || next.fx ? "ok" : "error");
      try {
        localStorage.setItem(FX_CACHE, JSON.stringify(next));
      } catch {}
    });
  }, [wantsRates, ratesState]);

  const codes = useMemo(() => {
    const s = new Set(allCurrencies());
    for (const p of POPULAR_CODES) s.add(p.toUpperCase());
    return s;
  }, []);
  const zones = useMemo(() => allZones(), []);
  const engine = useMemo(() => {
    if (!mod) return null;
    const rates = fx && (fx.ecb || fx.fx) ? { ...(fx.fx?.rates ?? {}), ...(fx.ecb?.rates ?? {}) } : null;
    return makeMath(mod, rates);
  }, [mod, fx]);

  const lines = useMemo(() => text.split("\n"), [text]);
  const out: Out[] = useMemo(() => {
    if (!engine) return [];
    return evaluateSheet(engine.math, engine.added, lines, { codes, rates: ratesState, now, decimals: dec === "auto" ? null : Number(dec), zones });
  }, [engine, lines, codes, ratesState, now, dec, zones]);

  const answers = out.map((o) => (o.kind === "value" ? o.text : ""));
  const answersText = answers.join("\n").replace(/\n+$/, "");
  const sheetWithAnswers = lines.map((l, i) => (answers[i] ? `${l} = ${answers[i]}` : l)).join("\n");
  const lastAnswer = [...answers].reverse().find(Boolean) ?? "";
  const ratesDate = fx?.ecb?.date ?? fx?.fx?.date;

  const copyOne = (i: number) => {
    if (!answers[i]) return;
    void copyText(answers[i]);
    setCopied(i);
    setTimeout(() => setCopied((x) => (x === i ? null : x)), 1100);
  };
  const copyLink = () => {
    const u = new URL(window.location.href);
    u.search = "";
    u.searchParams.set("s", text.slice(0, 4000));
    void copyText(u.toString());
    setLinkDone(true);
    setTimeout(() => setLinkDone(false), 1200);
  };

  const rows = Math.max(lines.length, 6);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => setText(SAMPLE)}>
            {c.trySample}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="gap-1.5"
            onClick={() => {
              setText("");
              taRef.current?.focus();
            }}
          >
            <Trash2 size={15} aria-hidden="true" />
            {c.clear}
          </Button>
        </div>
        <Segmented
          label={t.decimals}
          value={dec}
          onChange={setDec}
          size="sm"
          options={[
            { value: "auto", label: t.auto },
            { value: "2", label: "0.00" },
            { value: "4", label: "0.0000" },
            { value: "6", label: "0.000000" },
          ]}
        />
      </div>

      <div className="overflow-hidden rounded-2xl border border-border bg-surface-card shadow-card">
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,42%)] sm:grid-cols-[minmax(0,1fr)_minmax(0,36%)]">
          <label htmlFor="nc-sheet" className="sr-only">
            {t.sheet}
          </label>
          <textarea
            id="nc-sheet"
            ref={taRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "c" && lastAnswer) {
                e.preventDefault();
                void copyText(lastAnswer);
              }
            }}
            wrap="off"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            dir="ltr"
            placeholder={t.placeholder}
            style={{ height: rows * LINE + 16 }}
            className="block w-full resize-none overflow-x-auto overflow-y-hidden whitespace-pre bg-transparent px-3 py-2 font-mono text-sm leading-7 text-text-primary outline-none placeholder:text-text-muted focus-visible:bg-brand-primary/[0.03]"
          />
          <ol aria-label={t.answers} aria-live="polite" className="border-s border-border bg-surface-section py-2 font-mono text-sm leading-7" dir="ltr">
            {lines.map((_, i) => {
              const o = out[i];
              return (
                <li key={i} className="h-7 min-w-0 px-2">
                  {o?.kind === "value" ? (
                    <button
                      type="button"
                      onClick={() => copyOne(i)}
                      title={`${o.text} (${c.copy})`}
                      className="block w-full truncate rounded-md px-1 text-end font-semibold text-brand-primary hover:bg-brand-primary/10 focus-visible:bg-brand-primary/10 focus-visible:outline-none"
                    >
                      {copied === i ? c.copied : o.text}
                    </button>
                  ) : o?.kind === "pending" ? (
                    <span className="flex h-7 items-center justify-end">
                      <Spinner size="sm" label={t.ratesLoading} />
                    </span>
                  ) : o?.kind === "error" && lines[i].trim().length > 1 ? (
                    <span className="block truncate px-1 text-end font-sans text-xs leading-7 text-text-muted" title={o.text}>
                      {o.text}
                    </span>
                  ) : null}
                </li>
              );
            })}
            {lines.length < rows && Array.from({ length: rows - lines.length }, (_, i) => <li key={`pad${i}`} className="h-7" aria-hidden="true" />)}
          </ol>
        </div>
      </div>

      {modErr && <p className="text-sm text-semantic-error">{t.engineError}</p>}
      {!mod && !modErr && (
        <p className="flex items-center gap-2 text-sm text-text-secondary">
          <Spinner size="sm" /> {t.engineLoading}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <CopyButton text={lastAnswer} c={c} variant="primary" label={t.copyLast} />
        <CopyButton text={answersText} c={c} label={t.copyAnswers} />
        <CopyButton text={sheetWithAnswers} c={c} label={t.copySheet} />
        <DownloadButton data={sheetWithAnswers} filename="calculations.txt" c={c} label={t.download} />
        <Button size="sm" variant="ghost" className="gap-1.5" onClick={copyLink}>
          <LinkIcon size={15} aria-hidden="true" />
          {linkDone ? c.copied : t.copyLink}
        </Button>
      </div>

      <p className="text-xs text-text-tertiary">
        {ratesState === "ok" && ratesDate ? fmt(t.ratesOk, { date: ratesDate }) : ratesState === "error" ? t.ratesError : t.ratesNote} {t.saved}
      </p>

      <details className="panel text-sm text-text-secondary">
        <summary className="cursor-pointer font-medium text-text-primary">{t.helpTitle}</summary>
        <ul className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-2" dir="ltr">
          {[
            "20% of 150",
            "80 - 15%",
            "25% off 60",
            "30 as a % of 120",
            "5 km in miles",
            "72 F to C",
            "$30 in EUR",
            "1,250 + 2k",
            "price = 20",
            "price * 3 + 10%",
            "prev / 2",
            "sum / total / avg",
            "today + 2 weeks",
            "days until 2027-01-01",
            "time in London",
            "Rent: 1200   (label)",
            "# heading, // note",
            "2 hours 30 minutes in minutes",
          ].map((x) => (
            <li key={x}>
              <code className="font-mono text-[13px]">{x}</code>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

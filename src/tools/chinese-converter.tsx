"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftRight, Upload } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Spinner } from "@/components/ui/Spinner";
import { CopyButton, DownloadButton, ErrorText, Segmented, fmt, useUrlState, type ToolProps } from "./kit";
import { CONFIG_IDS, REVERSE, convert, dictsFor, guessScript, makeConverter, parseDict, type ConfigId, type Dict, type DictName, type Piece } from "./_tk-rc-dev/opencc";

const SAMPLE = "我的头发很长。软件开发者在网络上下载了鼠标驱动程序，干杯！后天见，这里的面条很好吃。";
const BASE = "/data/opencc/";
const cache = new Map<DictName, Promise<Dict>>();
function loadDict(name: DictName): Promise<Dict> {
  let p = cache.get(name);
  if (!p) {
    p = fetch(BASE + name + ".txt")
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.text();
      })
      .then(parseDict);
    p.catch(() => cache.delete(name));
    cache.set(name, p);
  }
  return p;
}
const FROM_SIMPLIFIED = new Set<ConfigId>(["s2t", "s2tw", "s2twp", "s2hk"]);
const TO_SIMPLIFIED = new Set<ConfigId>(["t2s", "tw2s", "tw2sp", "hk2s"]);

export default function ChineseConverter({ t, c }: ToolProps) {
  const [cfg, setCfg] = useState<ConfigId>("s2twp");
  const [input, setInput] = useState(SAMPLE);
  const [dicts, setDicts] = useState<Partial<Record<DictName, Dict>>>({});
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState(false);
  const [view, setView] = useState<"text" | "review">("text");
  const [picks, setPicks] = useState<Record<number, string>>({});
  const [fileName, setFileName] = useState("converted.txt");
  const [deferred, setDeferred] = useState(input);
  const file = useRef<HTMLInputElement>(null);

  useUrlState({ cfg: { value: cfg, set: (v) => CONFIG_IDS.includes(v as ConfigId) && setCfg(v as ConfigId), default: "s2twp" } });

  useEffect(() => {
    const id = setTimeout(() => setDeferred(input), input.length > 50_000 ? 300 : 60);
    return () => clearTimeout(id);
  }, [input]);

  // Load what the mode needs, plus the two character tables for the script guess.
  const need = useMemo(() => [...new Set<DictName>([...dictsFor(cfg), "STCharacters", "TSCharacters"])], [cfg]);
  const missing = need.filter((n) => !dicts[n]);
  const missingKey = missing.join(",");
  useEffect(() => {
    if (!missingKey) return;
    let live = true;
    setLoading(true);
    setErr(false);
    Promise.all(missingKey.split(",").map((n) => loadDict(n as DictName).then((d) => [n, d] as const)))
      .then((pairs) => {
        if (!live) return;
        setDicts((prev) => ({ ...prev, ...Object.fromEntries(pairs) }));
        setLoading(false);
      })
      .catch(() => {
        if (!live) return;
        setErr(true);
        setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [missingKey]);

  const ready = dictsFor(cfg).every((n) => dicts[n]);
  const conv = useMemo(() => (ready ? makeConverter(cfg, dicts) : null), [ready, cfg, dicts]);
  const pieces: Piece[] = useMemo(() => (conv ? convert(conv, deferred) : []), [conv, deferred]);
  useEffect(() => setPicks({}), [pieces]);
  const output = useMemo(() => pieces.map((p, i) => picks[i] ?? p.to).join(""), [pieces, picks]);
  const changed = useMemo(() => pieces.reduce((n, p, i) => n + ((picks[i] ?? p.to) !== p.from ? Array.from(p.from).length : 0), 0), [pieces, picks]);
  const ambiguous = useMemo(() => pieces.reduce((n, p) => n + (p.alts ? 1 : 0), 0), [pieces]);

  const script = useMemo(() => guessScript(deferred, dicts.STCharacters, dicts.TSCharacters), [deferred, dicts.STCharacters, dicts.TSCharacters]);
  const mismatch = (script === "traditional" && FROM_SIMPLIFIED.has(cfg)) || (script === "simplified" && TO_SIMPLIFIED.has(cfg));

  const swap = () => {
    setCfg(REVERSE[cfg]);
    setInput(output);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <div className="w-full min-w-0 sm:w-auto sm:min-w-[22rem]">
          <Select label={t.mode} value={cfg} onChange={(v) => setCfg(v as ConfigId)} options={CONFIG_IDS.map((id) => ({ value: id, label: t[`cfg_${id}`], description: t[`cfgd_${id}`] }))} />
        </div>
        <Button variant="secondary" className="gap-1.5" onClick={swap} disabled={!output}>
          <ArrowLeftRight size={16} aria-hidden="true" />
          {t.swap}
        </Button>
        {loading && (
          <span className="flex items-center gap-2 pb-2 text-sm text-text-secondary">
            <Spinner size="sm" /> {t.loadingDict}
          </span>
        )}
      </div>
      {err && <ErrorText variant="panel" title={t.dictError} msg={t.dictErrorHint} />}
      {mismatch && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-semantic-warning" role="status">
          {script === "traditional" ? t.looksTraditional : t.looksSimplified}
          <Button size="sm" variant="secondary" onClick={() => setCfg(script === "traditional" ? "tw2s" : "s2twp")}>
            {script === "traditional" ? t.useT2S : t.useS2T}
          </Button>
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="cc-in" className="label mb-0">
              {t.input}
            </label>
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => file.current?.click()}>
                <Upload size={15} aria-hidden="true" />
                {c.openFile}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setInput(SAMPLE)}>
                {c.trySample}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setInput("")} disabled={!input}>
                {c.clear}
              </Button>
            </div>
          </div>
          <textarea
            id="cc-in"
            lang="zh"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            rows={12}
            placeholder={t.inputPh}
            className="block w-full resize-y rounded-xl border border-border bg-surface-card px-3 py-2 text-base leading-7 text-text-primary shadow-xs placeholder:text-text-muted hover:border-border-hover focus:border-brand-primary focus:shadow-focus focus:outline-none"
          />
          <input
            ref={file}
            type="file"
            hidden
            accept=".txt,.srt,.vtt,.ass,.md,.csv,.json,.html,text/*"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) {
                setInput(await f.text());
                setFileName(f.name.replace(/(\.[^.]+)?$/, `.${cfg}$1`));
              }
              e.target.value = "";
            }}
          />
        </div>
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="label mb-0">{t.output}</span>
            <Segmented
              label={t.view}
              size="sm"
              value={view}
              onChange={setView}
              options={[
                { value: "text", label: t.viewText },
                { value: "review", label: t.viewReview },
              ]}
            />
          </div>
          {view === "text" ? (
            <textarea
              lang={TO_SIMPLIFIED.has(cfg) ? "zh-Hans" : "zh-Hant"}
              readOnly
              value={output}
              rows={12}
              aria-label={t.output}
              className="block w-full resize-y rounded-xl border border-border bg-surface-section px-3 py-2 text-base leading-7 text-text-primary focus:border-brand-primary focus:shadow-focus focus:outline-none"
            />
          ) : (
            <div lang={TO_SIMPLIFIED.has(cfg) ? "zh-Hans" : "zh-Hant"} className="max-h-[22rem] min-h-[19.5rem] overflow-auto whitespace-pre-wrap break-words rounded-xl border border-border bg-surface-section px-3 py-2 text-base leading-8 text-text-primary">
              {pieces.map((p, i) => {
                const to = picks[i] ?? p.to;
                if (p.alts)
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        const alts = p.alts!;
                        const next = alts[(alts.indexOf(to) + 1) % alts.length];
                        setPicks((x) => ({ ...x, [i]: next }));
                      }}
                      title={fmt(t.altTitle, { from: p.from, alts: p.alts.join(" / ") })}
                      className="rounded-sm bg-semantic-warning/15 underline decoration-semantic-warning decoration-dotted underline-offset-4 hover:bg-semantic-warning/25 focus-visible:shadow-focus focus-visible:outline-none"
                    >
                      {to}
                    </button>
                  );
                if (to !== p.from)
                  return (
                    <mark key={i} title={p.from} className="rounded-sm bg-brand-primary/12 text-text-primary">
                      {to}
                    </mark>
                  );
                return <span key={i}>{to}</span>;
              })}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <CopyButton text={output} c={c} variant="primary" />
            <DownloadButton data={output} filename={fileName} c={c} />
          </div>
          <div className="flex flex-wrap gap-1.5" aria-live="polite">
            <Badge>{fmt(t.changedN, { n: changed.toLocaleString() })}</Badge>
            {ambiguous > 0 && (
              <Badge variant="warning">
                {fmt(t.ambiguousN, { n: ambiguous })}
              </Badge>
            )}
          </div>
          {ambiguous > 0 && view === "text" && <p className="text-xs text-text-tertiary">{t.reviewHint}</p>}
        </div>
      </div>
      <p className="text-xs text-text-tertiary">{t.credit}</p>
    </div>
  );
}

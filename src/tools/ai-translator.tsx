"use client";
import { useDeferredValue, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { ArrowLeftRight, Globe, Square } from "@/components/icons";
import { Controls, CopyButton, DownloadButton, ErrorText, fmt, PaneHeader, type ToolProps } from "./kit";
import { classifyError, isReady, useAiModel } from "./_ai-writing/ai";
import { AiStatus, JobProgress } from "./_ai-writing/AiStatus";
import { detectOffline, langName } from "./_ai-writing/detect";
import { MULTI_LANG } from "./_ai-writing/samples";
import { TextInput } from "./_ai-writing/TextInput";
import { intlLocale } from "@/lib/i18n";

// Languages Chrome's on-device Translator offers (BCP 47).
const LANGS = ["en", "ar", "bg", "bn", "cs", "da", "de", "el", "es", "fi", "fr", "he", "hi", "hr", "hu", "id", "it", "ja", "kn", "ko", "lt", "mr", "nl", "no", "pl", "pt", "ro", "ru", "sk", "sl", "sv", "ta", "te", "th", "tr", "uk", "vi", "zh", "zh-Hant"];
const ALIAS: Record<string, string> = { nb: "no", nn: "no", iw: "he", "zh-Hans": "zh", "zh-CN": "zh", "zh-TW": "zh-Hant" };
const norm = (l: string) => ALIAS[l] ?? l;

function defaultTarget() {
  const l = typeof document !== "undefined" ? intlLocale(document.documentElement.lang).slice(0, 2) : "en";
  return LANGS.includes(l) && l !== "es" ? l : "en";
}

export default function AiTranslator({ t, c }: ToolProps) {
  const [text, setText] = useState(MULTI_LANG);
  const [src, setSrc] = useState("auto");
  const [tgt, setTgt] = useState(defaultTarget);
  const [out, setOut] = useState("");
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [aiDetected, setAiDetected] = useState<{ for: string; lang: string } | null>(null);
  const abort = useRef<AbortController | null>(null);

  const names = useMemo(() => {
    const m: Record<string, string> = {};
    for (const l of LANGS) m[l] = langName(l);
    return m;
  }, []);
  const options = useMemo(() => LANGS.map((l) => ({ value: l, label: names[l] })).sort((a, b) => a.label.localeCompare(b.label)), [names]);

  const deferred = useDeferredValue(text);
  const guessed = useMemo(() => {
    if (src !== "auto" || !deferred.trim()) return null;
    const g = detectOffline(deferred, 1)[0];
    return g ? norm(g.lang) : null;
  }, [src, deferred]);
  const source = src !== "auto" ? src : aiDetected?.for === text ? aiDetected.lang : guessed;
  const pairOk = !!source && LANGS.includes(source) && source !== tgt;

  const detector = useAiModel("LanguageDetector", src === "auto" ? {} : null);
  const tr = useAiModel("Translator", pairOk ? { sourceLanguage: source, targetLanguage: tgt } : null);
  // The Translator global decides support; with no pair yet, show whether the API exists at all.
  const apiMissing = typeof self !== "undefined" && !("Translator" in self);

  async function run() {
    setErr(null);
    if (!text.trim()) return;
    const ac = new AbortController();
    abort.current = ac;
    setBusy(true);
    setOut("");
    try {
      let from = source;
      if (src === "auto" && isReady(detector.state)) {
        try {
          const d = await detector.get();
          const r = await d.detect(text.slice(0, 5000));
          const top = r?.[0]?.detectedLanguage;
          if (top && top !== "und") {
            from = norm(top);
            setAiDetected({ for: text, lang: from });
          }
        } catch {
          /* keep the offline guess */
        }
      }
      if (!from || !LANGS.includes(from)) {
        setErr(from ? fmt(t.unsupportedLang, { lang: langName(from) }) : t.cantDetect);
        return;
      }
      if (from === tgt) {
        setOut(text);
        return;
      }
      const T = (self as unknown as { Translator?: { create: (o: object) => Promise<{ translate: (s: string, o?: object) => Promise<string>; destroy?: () => void }> } }).Translator;
      if (!T) throw Object.assign(new Error("Translator"), { name: "NotSupportedError" });
      // When the detected language differs from the pair the hook prepared, create directly.
      const inst = from === source ? await tr.get() : await T.create({ sourceLanguage: from, targetLanguage: tgt });
      // Paragraph by paragraph: keeps each request small and shows progress on long text.
      const parts = text.split(/(\n+)/);
      let acc = "";
      const real = parts.filter((p) => p.trim()).length;
      let done = 0;
      for (const p of parts) {
        if (ac.signal.aborted) break;
        if (!p.trim()) {
          acc += p;
          continue;
        }
        acc += await inst.translate(p, { signal: ac.signal });
        done++;
        setOut(acc);
        if (real > 3) setJob(done / real);
      }
      if (from !== source) inst.destroy?.();
    } catch (e) {
      const k = classifyError(e);
      if (k.kind === "aborted") return;
      setErr(k.kind === "activation" ? t.aiNeedsClick : k.kind === "unsupported" ? t.aiHelpLangPair : k.kind === "quota" ? t.aiTooLong : fmt(t.aiFailed, { msg: k.message }));
    } finally {
      setBusy(false);
      setJob(null);
      abort.current = null;
    }
  }

  function swap() {
    if (!source) return;
    const newSrc = tgt;
    setTgt(source);
    setSrc(newSrc);
    if (out) {
      setText(out);
      setOut("");
    }
  }

  const status = apiMissing ? "unsupported" : pairOk ? tr.state : "available";

  return (
    <div className="space-y-4">
      <Controls>
        <Select label={t.from} value={src} onChange={setSrc} containerClassName="w-56" searchable options={[{ value: "auto", label: source && src === "auto" ? fmt(t.detected, { lang: names[source] ?? langName(source) }) : t.detect }, ...options]} />
        <IconButton label={t.swap} variant="secondary" className="mb-0.5" onClick={swap} disabled={!source}>
          <ArrowLeftRight size={18} aria-hidden="true" />
        </IconButton>
        <Select label={t.to} value={tgt} onChange={setTgt} containerClassName="w-56" searchable options={options} />
      </Controls>

      {(apiMissing || pairOk) && <AiStatus t={t} apis={["Translator"]} state={status} progress={tr.progress} langPair={!apiMissing} onDownload={() => tr.get().catch(() => {})} />}

      <div className="grid gap-4 lg:grid-cols-2">
        <TextInput value={text} set={setText} c={c} label={source ? names[source] ?? langName(source) : c.input} openLabel={t.openFile} placeholder={t.placeholder} example={MULTI_LANG} exampleLabel={t.example} />
        <div className="min-w-0">
          <PaneHeader label={names[tgt]} htmlFor="tr-out">
            <DownloadButton data={out} filename={`translation-${tgt}.txt`} c={c} />
            <CopyButton text={out} c={c} />
          </PaneHeader>
          <textarea id="tr-out" readOnly value={out} dir="auto" lang={tgt} placeholder={t.outPh} className="field min-h-40 max-h-[70vh] resize-y bg-surface-section text-[15px] leading-6 [field-sizing:content]" />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="primary" className="gap-1.5" isLoading={busy} disabled={!text.trim() || busy || apiMissing} onClick={run}>
          <Globe size={16} aria-hidden="true" />
          {t.translate}
        </Button>
        {busy && (
          <Button type="button" variant="secondary" className="gap-1.5" onClick={() => abort.current?.abort()}>
            <Square size={14} aria-hidden="true" />
            {t.stop}
          </Button>
        )}
        <span className="text-xs text-text-tertiary" dir="ltr">
          {[...text].length.toLocaleString()} → {[...out].length.toLocaleString()}
        </span>
      </div>
      {job !== null && <JobProgress label={t.translating} value={job} />}
      <ErrorText msg={err} />
    </div>
  );
}

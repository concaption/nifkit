"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, FileText, Pause, Play, Square } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Textarea } from "@/components/ui/Textarea";
import { ChipGroup, ErrorText, MoreOptions, Panel, Segmented, download, fmt, type ToolProps, useRecordFiles, useUrlState } from "./kit";
import { Input } from "@/components/ui/Input";
import { ELEVEN_DEFAULT_VOICES, OPENAI_VOICES, TTS_MODELS, costOf, listElevenVoices, synthesize, type TtsProvider, type Voice } from "./_tk-byok/tts";
import { byokErrorText, KeyGate, useKeyReady } from "./_tk-byok/ui";
import { concat, type Pcm } from "./_media/audio";
import { AudioResult, ProgressBar } from "./_media/ui";
import { chunks, wordEnd } from "./_media-2/text";
import type { KokoroIn, KokoroOut } from "./_media-2/kokoro.worker";
import { intlLocale } from "@/lib/i18n";

const MODEL_MB = 92;
const SAMPLE_TEXT =
  "Hello! This text is read aloud right here in your browser. Paste an article, an email or your own notes, pick a voice, and press play. Nothing is uploaded.";

/** Kokoro v1.0 English voices: a = American, b = British; f = female, m = male. */
const NEURAL_VOICES: { id: string; name: string; accent: "us" | "uk"; gender: "f" | "m" }[] = [
  ["af_heart", "Heart"], ["af_bella", "Bella"], ["af_nicole", "Nicole"], ["af_aoede", "Aoede"], ["af_kore", "Kore"], ["af_sarah", "Sarah"],
  ["af_nova", "Nova"], ["af_sky", "Sky"], ["af_alloy", "Alloy"], ["af_jessica", "Jessica"], ["af_river", "River"],
  ["am_michael", "Michael"], ["am_fenrir", "Fenrir"], ["am_puck", "Puck"], ["am_echo", "Echo"], ["am_eric", "Eric"], ["am_liam", "Liam"],
  ["am_onyx", "Onyx"], ["am_adam", "Adam"], ["am_santa", "Santa"],
  ["bf_emma", "Emma"], ["bf_isabella", "Isabella"], ["bf_alice", "Alice"], ["bf_lily", "Lily"],
  ["bm_george", "George"], ["bm_fable", "Fable"], ["bm_lewis", "Lewis"], ["bm_daniel", "Daniel"],
].map(([id, name]) => ({ id, name, accent: id[0] === "a" ? "us" : "uk", gender: id[1] as "f" | "m" }));

function useVoices() {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    if (typeof speechSynthesis === "undefined") return;
    const upd = () => setVoices(speechSynthesis.getVoices());
    upd();
    speechSynthesis.addEventListener("voiceschanged", upd);
    return () => speechSynthesis.removeEventListener("voiceschanged", upd);
  }, []);
  return voices;
}

function langName(code: string, ui: string) {
  try {
    return new Intl.DisplayNames([ui], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}

export default function TextToSpeech({ t, c }: ToolProps) {
  const ui = (typeof document !== "undefined" && intlLocale(document.documentElement.lang)) || "en";
  const [mode, setMode] = useState<"browser" | "neural" | "cloud">("browser");
  const [text, setText] = useState("");
  const fileIn = useRef<HTMLInputElement>(null);
  const record = useRecordFiles({ accept: ".txt,.md,text/plain", restore: (fs) => void fs[0].text().then(setText) });
  const supported = typeof window !== "undefined" && "speechSynthesis" in window;

  /* ---------- browser voices ---------- */
  const voices = useVoices();
  const langs = useMemo(() => {
    const m = new Map<string, number>();
    for (const v of voices) {
      const base = v.lang.split(/[-_]/)[0].toLowerCase();
      m.set(base, (m.get(base) ?? 0) + 1);
    }
    return [...m.keys()].map((k) => ({ value: k, label: langName(k, ui) })).sort((a, b) => a.label.localeCompare(b.label, ui));
  }, [voices, ui]);
  const [lang, setLang] = useState("");
  const [voiceURI, setVoiceURI] = useState("");
  useEffect(() => {
    if (lang || !langs.length) return;
    const want = ui.split("-")[0].toLowerCase();
    setLang(langs.find((l) => l.value === want)?.value ?? langs.find((l) => l.value === "en")?.value ?? langs[0].value);
  }, [langs, lang, ui]);
  const langVoices = useMemo(() => voices.filter((v) => v.lang.split(/[-_]/)[0].toLowerCase() === lang), [voices, lang]);
  useEffect(() => {
    if (langVoices.some((v) => v.voiceURI === voiceURI)) return;
    // Prefer voices that run on the device, so the text stays local unless the person picks an online one.
    const local = langVoices.filter((v) => v.localService);
    const best = local.find((v) => v.default) ?? local.find((v) => /natural|neural|premium|enhanced/i.test(v.name)) ?? local[0] ?? langVoices[0];
    setVoiceURI(best?.voiceURI ?? "");
  }, [langVoices, voiceURI]);
  const [rate, setRate] = useState(1);
  const [pitch, setPitch] = useState(1);
  const [volume, setVolume] = useState(1);
  const [state, setState] = useState<"idle" | "speaking" | "paused">("idle");
  const [word, setWord] = useState<[number, number] | null>(null);
  const run = useRef(0);

  const stopSpeech = useCallback(() => {
    run.current++;
    if (supported) speechSynthesis.cancel();
    setState("idle");
    setWord(null);
  }, [supported]);
  useEffect(() => stopSpeech, [stopSpeech]);

  function speak() {
    if (!supported || !text.trim()) return;
    stopSpeech();
    const id = run.current;
    const voice = voices.find((v) => v.voiceURI === voiceURI);
    // Short chunks: some engines stop silently on long utterances (Chrome stops after about 15 seconds).
    const list = chunks(text, 220, voice?.lang);
    let i = 0;
    const next = () => {
      if (run.current !== id) return;
      if (i >= list.length) {
        setState("idle");
        setWord(null);
        return;
      }
      const ch = list[i++];
      const u = new SpeechSynthesisUtterance(ch.text);
      if (voice) u.voice = voice;
      u.lang = voice?.lang ?? lang;
      u.rate = rate;
      u.pitch = pitch;
      u.volume = volume;
      u.onboundary = (e) => {
        if (run.current !== id || e.name === "sentence") return;
        const s = ch.start + e.charIndex;
        setWord([s, e.charLength ? s + e.charLength : wordEnd(text, s)]);
      };
      u.onend = next;
      u.onerror = (e) => {
        if (e.error !== "interrupted" && e.error !== "canceled") next();
      };
      speechSynthesis.speak(u);
    };
    setState("speaking");
    next();
  }

  /* ---------- neural (Kokoro) ---------- */
  const [nVoice, setNVoice] = useState("af_heart");
  const [nSpeed, setNSpeed] = useState(1);
  const [phase, setPhase] = useState<null | "download" | "run">(null);
  const [dl, setDl] = useState(0);
  const [done, setDone] = useState<[number, number]>([0, 0]);
  const [out, setOut] = useState<Pcm | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const worker = useRef<Worker | null>(null);
  const pending = useRef(new Map<number, { ok: (p: Float32Array, r: number) => void; fail: (e: string) => void }>());
  const cancel = useRef(false);
  const ready = useRef(false);

  const getWorker = useCallback(() => {
    if (worker.current) return worker.current;
    const w = new Worker(new URL("./_media-2/kokoro.worker.ts", import.meta.url));
    w.onmessage = (e: MessageEvent<KokoroOut>) => {
      const m = e.data;
      if (m.type === "download") setDl(m.value);
      else if (m.type === "ready") ready.current = true;
      else if (m.type === "audio") pending.current.get(m.id)?.ok(m.audio, m.rate);
      else if (m.type === "error") {
        if (m.id != null) pending.current.get(m.id)?.fail(m.message);
        else for (const p of pending.current.values()) p.fail(m.message);
      }
    };
    w.onerror = () => {
      for (const p of pending.current.values()) p.fail("worker");
    };
    worker.current = w;
    return w;
  }, []);
  useEffect(
    () => () => {
      worker.current?.terminate();
      worker.current = null;
    },
    [],
  );

  async function generate() {
    if (!text.trim()) return;
    setErr(null);
    setOut(null);
    cancel.current = false;
    const list = chunks(text, 300, "en");
    setDone([0, list.length]);
    setPhase(ready.current ? "run" : "download");
    const w = getWorker();
    const parts: Pcm[] = [];
    try {
      for (let i = 0; i < list.length; i++) {
        if (cancel.current) break;
        const id = i + 1;
        const audio = await new Promise<{ a: Float32Array; r: number }>((ok, fail) => {
          pending.current.set(id, { ok: (a, r) => ok({ a, r }), fail });
          w.postMessage({ type: "speak", id, text: list[i].text.trim(), voice: nVoice, speed: nSpeed } satisfies KokoroIn);
        });
        pending.current.delete(id);
        setPhase("run");
        parts.push({ ch: [audio.a], rate: audio.r });
        setDone([i + 1, list.length]);
        setOut(concat(parts));
      }
    } catch {
      setErr(t.neuralFailed);
    }
    pending.current.clear();
    setPhase(null);
  }

  /* ---------- cloud voices with the user's own key (OpenAI, ElevenLabs; key vault) ---------- */
  const [cp, setCp] = useState<TtsProvider>("openai");
  const [cModel, setCModel] = useState("gpt-4o-mini-tts");
  const [cVoice, setCVoice] = useState("coral");
  const [cSpeed, setCSpeed] = useState(1);
  const [cInstr, setCInstr] = useState("");
  const [stab, setStab] = useState(0.5);
  const [sim, setSim] = useState(0.75);
  const [elVoices, setElVoices] = useState<Voice[]>(ELEVEN_DEFAULT_VOICES);
  const [cBusy, setCBusy] = useState<[number, number] | null>(null);
  const [cOut, setCOut] = useState<{ url: string; blob: Blob } | null>(null);
  const [cErr, setCErr] = useState<string | null>(null);
  const cAbort = useRef<AbortController | null>(null);
  const cKey = useKeyReady(cp);
  useUrlState({
    engine: { value: mode, set: (v) => (v === "browser" || v === "neural" || v === "cloud") && setMode(v), default: "browser" },
    cloud: { value: cp, set: (v) => (v === "openai" || v === "elevenlabs") && setCp(v), default: "openai" },
  });
  useEffect(() => {
    if (TTS_MODELS.find((m) => m.id === cModel)?.provider === cp) return;
    setCModel(cp === "openai" ? "gpt-4o-mini-tts" : "eleven_multilingual_v2");
    setCVoice(cp === "openai" ? "coral" : ELEVEN_DEFAULT_VOICES[0].id);
  }, [cp, cModel]);
  useEffect(() => {
    if (cp !== "elevenlabs" || !cKey.ready || mode !== "cloud") return;
    const ac = new AbortController();
    listElevenVoices(ac.signal)
      .then((v) => v.length && setElVoices(v))
      .catch(() => {});
    return () => ac.abort();
  }, [cp, cKey.ready, mode]);
  useEffect(() => () => void (cOut && URL.revokeObjectURL(cOut.url)), [cOut]);
  const cm = TTS_MODELS.find((m) => m.id === cModel) ?? TTS_MODELS[0];
  const cost = costOf(cModel, text.length);
  async function cloudGenerate() {
    if (!text.trim() || cBusy || !cKey.ready) return;
    setCErr(null);
    setCOut(null);
    setCBusy([0, 0]);
    const ac = new AbortController();
    cAbort.current = ac;
    try {
      const blob = await synthesize({ provider: cp, model: cModel, voice: cVoice, text, speed: cSpeed, instructions: cInstr, stability: cp === "elevenlabs" ? stab : undefined, similarity: cp === "elevenlabs" ? sim : undefined, signal: ac.signal, onPart: (d, n) => setCBusy([d, n]) });
      setCOut({ url: URL.createObjectURL(blob), blob });
    } catch (e) {
      setCErr(byokErrorText(e, c, cp, { quota: fmt(t.cloudQuota, { name: cp === "openai" ? "OpenAI" : "ElevenLabs" }) }));
    } finally {
      setCBusy(null);
      cAbort.current = null;
    }
  }

  const busy = phase != null;
  const chars = text.length;

  return (
    <div className="space-y-4">
      <Segmented
        label={t.engine}
        value={mode}
        onChange={(m) => {
          stopSpeech();
          setMode(m);
        }}
        options={[
          { value: "browser", label: t.engineBrowser },
          { value: "neural", label: t.engineNeural },
          { value: "cloud", label: t.engineCloud },
        ]}
      />

      <Panel className="space-y-3">
        {state === "idle" ? (
          <Textarea label={t.text} rows={8} value={text} dir="auto" placeholder={t.placeholder} onChange={(e) => setText(e.target.value)} />
        ) : (
          <div>
            <div className="mb-2 text-sm font-medium text-text-primary">{t.text}</div>
            <div className="max-h-80 overflow-auto whitespace-pre-wrap subpanel text-sm leading-relaxed text-text-primary" dir="auto" aria-live="off">
              {word ? (
                <>
                  {text.slice(0, word[0])}
                  <mark className="rounded-sm bg-brand-primary-light px-0.5 text-text-primary">{text.slice(word[0], word[1])}</mark>
                  {text.slice(word[1])}
                </>
              ) : (
                text
              )}
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="ghost" className="gap-1.5" disabled={state !== "idle"} onClick={() => fileIn.current?.click()}>
            <FileText size={14} aria-hidden="true" />
            {t.openTxt}
          </Button>
          {!text && (
            <Button size="sm" variant="ghost" onClick={() => setText(SAMPLE_TEXT)}>
              {c.trySample ?? t.trySample}
            </Button>
          )}
          {text && state === "idle" && (
            <Button size="sm" variant="ghost" onClick={() => setText("")}>
              {t.clear}
            </Button>
          )}
          <span className="ms-auto text-xs text-text-tertiary tabular-nums">{fmt(t.chars, { n: chars.toLocaleString(ui) })}</span>
        </div>
        <input
          ref={fileIn}
          type="file"
          accept=".txt,.md,text/plain"
          hidden
          onChange={async (e) => {
            const f = record(e.target.files)[0];
            e.target.value = "";
            if (f) setText(await f.text());
          }}
        />
      </Panel>

      {mode === "browser" ? (
        <Panel className="space-y-4">
          {!supported ? (
            <ErrorText msg={t.noSynth} />
          ) : !voices.length ? (
            <p className="text-sm text-text-secondary">{t.loadingVoices}</p>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Select label={t.language} value={lang} onChange={setLang} options={langs} searchable />
                <Select
                  label={t.voice}
                  value={voiceURI}
                  onChange={setVoiceURI}
                  options={langVoices.map((v) => ({ value: v.voiceURI, label: v.name, description: `${v.lang}${v.localService ? "" : ` · ${t.online}`}` }))}
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <Slider label={t.rate} value={rate} onChange={setRate} min={0.5} max={2} step={0.05} showValue formatValue={(v) => `${v.toFixed(2)}x`} thumbLabel={t.rate} />
                <Slider label={t.pitch} value={pitch} onChange={setPitch} min={0} max={2} step={0.05} showValue formatValue={(v) => v.toFixed(2)} thumbLabel={t.pitch} />
                <Slider label={t.volume} value={volume} onChange={setVolume} min={0} max={1} step={0.05} showValue formatValue={(v) => `${Math.round(v * 100)}%`} thumbLabel={t.volume} />
              </div>
            </>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {state === "idle" && (
              <Button variant="primary" className="gap-1.5" disabled={!supported || !text.trim() || !voices.length} onClick={speak}>
                <Play size={15} aria-hidden="true" />
                {t.speak}
              </Button>
            )}
            {state === "speaking" && (
              <Button
                variant="secondary"
                className="gap-1.5"
                onClick={() => {
                  speechSynthesis.pause();
                  setState("paused");
                }}
              >
                <Pause size={15} aria-hidden="true" />
                {t.pause}
              </Button>
            )}
            {state === "paused" && (
              <Button
                variant="primary"
                className="gap-1.5"
                onClick={() => {
                  speechSynthesis.resume();
                  setState("speaking");
                }}
              >
                <Play size={15} aria-hidden="true" />
                {t.resume}
              </Button>
            )}
            {state !== "idle" && (
              <Button variant="ghost" className="gap-1.5" onClick={stopSpeech}>
                <Square size={15} aria-hidden="true" />
                {t.stop}
              </Button>
            )}
          </div>
          <p className="text-xs text-text-tertiary">{t.browserNote}</p>
        </Panel>
      ) : mode === "cloud" ? (
        <Panel className="space-y-4">
          <ChipGroup label={t.cloudProvider} showLabel="inline" value={cp} onChange={setCp} options={[{ value: "openai" as const, label: "OpenAI" }, { value: "elevenlabs" as const, label: "ElevenLabs" }]} />
          <KeyGate c={c} providers={[cp]} value={cp} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Select label={t.cloudModel} value={cModel} onChange={setCModel} searchable={false} options={TTS_MODELS.filter((m) => m.provider === cp).map((m) => ({ value: m.id, label: m.label, description: m.unit === "usd" ? fmt(t.cloudPriceUsd, { p: `$${(m.per1k * 1000).toFixed(0)}` }) : fmt(t.cloudPriceCredits, { p: m.per1k / 1000 }) }))} />
            <Select
              label={t.voice}
              value={cVoice}
              onChange={setCVoice}
              searchable={cp === "elevenlabs"}
              options={cp === "openai" ? OPENAI_VOICES.map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) })) : elVoices.map((v) => ({ value: v.id, label: v.name, description: v.desc }))}
            />
          </div>
          <Slider label={t.rate} value={cSpeed} onChange={setCSpeed} min={cp === "openai" ? 0.25 : 0.7} max={cp === "openai" ? 4 : 1.2} step={0.05} showValue formatValue={(v) => `${v.toFixed(2)}x`} thumbLabel={t.rate} />
          {cm.instructions && <Input label={t.cloudInstr} dir="auto" value={cInstr} onChange={(e) => setCInstr(e.target.value)} placeholder={t.cloudInstrPh} />}
          {cp === "elevenlabs" && (
            <MoreOptions c={c}>
              <div className="grid gap-4 sm:grid-cols-2">
                <Slider label={t.cloudStability} value={stab} onChange={setStab} min={0} max={1} step={0.05} showValue formatValue={(v) => v.toFixed(2)} thumbLabel={t.cloudStability} />
                <Slider label={t.cloudSimilarity} value={sim} onChange={setSim} min={0} max={1} step={0.05} showValue formatValue={(v) => v.toFixed(2)} thumbLabel={t.cloudSimilarity} />
              </div>
            </MoreOptions>
          )}
          <div className="flex flex-wrap items-center gap-3">
            {cBusy ? (
              <Button variant="secondary" className="gap-1.5" onClick={() => cAbort.current?.abort()}>
                <Square size={15} aria-hidden="true" />
                {c.cancel ?? t.cancel}
              </Button>
            ) : (
              <Button variant="primary" disabled={!text.trim() || !cKey.ready} onClick={cloudGenerate}>
                {t.generate}
              </Button>
            )}
            <span className="text-xs text-text-tertiary">{cost.unit === "usd" ? fmt(t.cloudCostUsd, { cost: `$${cost.value < 0.01 ? cost.value.toFixed(4) : cost.value.toFixed(2)}` }) : fmt(t.cloudCostCredits, { n: Math.ceil(cost.value).toLocaleString(ui) })}</span>
          </div>
          {cBusy && cBusy[1] > 0 && <ProgressBar value={cBusy[0] / cBusy[1]} label={fmt(t.generating, { i: cBusy[0], n: cBusy[1] })} />}
          <ErrorText msg={cErr} />
          {cOut && (
            <div className="space-y-2 subpanel">
              <audio controls src={cOut.url} className="w-full" />
              <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => download(cOut.blob, "speech.mp3", "audio/mpeg")}>
                <Download size={14} aria-hidden="true" />
                {fmt(t.cloudDownload, { size: `${(cOut.blob.size / 1048576).toFixed(1)} MB` })}
              </Button>
            </div>
          )}
          <p className="text-xs text-text-tertiary">{t.cloudNote}</p>
        </Panel>
      ) : (
        <Panel className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label={t.voice}
              value={nVoice}
              onChange={setNVoice}
              options={NEURAL_VOICES.map((v) => ({ value: v.id, label: v.name, description: `${v.accent === "us" ? t.accentUs : t.accentUk} · ${v.gender === "f" ? t.female : t.male}` }))}
            />
            <Slider label={t.rate} value={nSpeed} onChange={setNSpeed} min={0.5} max={2} step={0.05} showValue formatValue={(v) => `${v.toFixed(2)}x`} thumbLabel={t.rate} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" isLoading={busy} disabled={busy || !text.trim()} onClick={generate}>
              {t.generate}
            </Button>
            {busy && (
              <Button variant="ghost" onClick={() => (cancel.current = true)}>
                {c.cancel ?? t.cancel}
              </Button>
            )}
          </div>
          {phase === "download" && <ProgressBar value={dl} label={fmt(t.downloadingModel, { p: Math.round(dl * 100), mb: MODEL_MB })} />}
          {phase === "run" && <ProgressBar value={done[1] ? done[0] / done[1] : 0} label={fmt(t.generating, { i: done[0], n: done[1] })} />}
          <ErrorText msg={err} />
          <p className="text-xs text-text-tertiary">{fmt(t.neuralNote, { mb: MODEL_MB })}</p>
        </Panel>
      )}
      {mode === "neural" && out && <AudioResult pcm={out} t={t} c={c} name="speech" defaultFormat="mp3-192" />}
    </div>
  );
}

"use client";
// Quran recitation player: listen ayah by ayah with the current ayah highlighted (and kept in view), repeat
// each ayah N times, repeat the whole range, pause between ayahs, playback speed and a choice of reciters.
// Audio streams from everyayah.com (one MP3 per ayah); only the audio file is requested, nothing else is sent.
// The text shown is the Tanzil Uthmani text from this site, unchanged.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { BookOpen, Globe, Pause, Play, Repeat, SkipForward, StopCircle } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { cn } from "@/lib/utils";
import { Segmented, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, Note, SettingsPanel, Toggle } from "./_pdf-3/ui";
import { num, pageLang } from "./_faith/format";
import { useArabicFont } from "./_islamic-2/arabic-font";
import { ayahCount, isRef, refKey, splitBasmala, surahMeta, type Ref } from "./_quran/core";
import { pickTranslation, toolLink, trFont, useSurahs, useTranslations } from "./_quran/data";
import { AUDIO_HOST, RECITERS, audioUrl, needsBasmala } from "./_quran/audio";
import { AyahMark, Basmala, Sources, TrNotes, refLabel, surahOptions } from "./_quran/ui";

const RATES = ["0.5", "0.75", "1", "1.25", "1.5"] as const;
type Rate = (typeof RATES)[number];
type S = { s: number; from: number; to: number; reciter: string; rate: Rate; repeat: number; rounds: number; gap: number; basmala: boolean; follow: boolean; tr: boolean; trId: string; size: number };
const DEF: S = { s: 1, from: 1, to: 7, reciter: "alafasy", rate: "1", repeat: 1, rounds: 1, gap: 0, basmala: true, follow: true, tr: false, trId: "auto", size: 28 };
type Phase = "basmala" | "ayah";

export default function QuranRecitation({ t }: ToolProps) {
  const lang = pageLang();
  const font = useArabicFont("quran");
  const [s, set, reset, changed] = useStoredSettings<S>("quran-recitation", DEF);
  const translations = useTranslations();
  const trDef = pickTranslation(translations, s.trId, lang);
  const reciter = RECITERS.find((r) => r.id === s.reciter) ?? RECITERS[0];
  const count = ayahCount(s.s) || 7;
  const from = Math.min(Math.max(1, s.from), count);
  const to = Math.min(Math.max(from, s.to), count);
  const refs: Ref[] = useMemo(() => Array.from({ length: to - from + 1 }, (_, i) => ({ s: s.s, a: from + i })), [s.s, from, to]);
  const { data, ready, error } = useSurahs([s.s], s.tr && trDef ? trDef.path : null);
  const doc = data.get(s.s);

  const [idx, setIdx] = useState(0);
  const [phase, setPhase] = useState<Phase>("ayah");
  const [rep, setRep] = useState(1);
  const [round, setRound] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [err, setErr] = useState("");

  const audio = useRef<HTMLAudioElement | null>(null);
  const pre = useRef<HTMLAudioElement | null>(null);
  const timer = useRef<number | null>(null);
  const pending = useRef<(() => void) | null>(null);
  const pos = useRef({ i: 0, rep: 1, round: 1, phase: "ayah" as Phase });
  const opts = useRef({ s, refs, reciter });
  opts.current = { s, refs, reciter };
  const listRef = useRef<HTMLOListElement>(null);

  // deep link: ?s=18&a=10&to=20
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const sr = Number(q.get("s"));
    const a = Number(q.get("a")) || 1;
    if (isRef({ s: sr, a })) {
      const end = Number(q.get("to"));
      set({ s: sr, from: a, to: end >= a && end <= ayahCount(sr) ? end : q.get("a") ? a : ayahCount(sr) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const clearTimer = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    pending.current = null;
  };
  const sync = () => {
    const p = pos.current;
    setIdx(p.i);
    setPhase(p.phase);
    setRep(p.rep);
    setRound(p.round);
  };
  const load = useCallback((i: number, ph: Phase) => {
    const el = audio.current;
    const o = opts.current;
    const r = o.refs[i];
    if (!el || !r) return;
    pos.current = { ...pos.current, i, phase: ph };
    sync();
    setErr("");
    el.src = ph === "basmala" ? audioUrl(o.reciter.folder, 1, 1) : audioUrl(o.reciter.folder, r.s, r.a);
    el.defaultPlaybackRate = el.playbackRate = +o.s.rate;
    el.play().catch((e: Error) => {
      if (e.name !== "AbortError") setErr(e.message);
    });
    const next = ph === "basmala" ? r : o.refs[i + 1];
    if (pre.current && next) pre.current.src = audioUrl(o.reciter.folder, next.s, next.a);
    if (typeof navigator !== "undefined" && "mediaSession" in navigator && typeof MediaMetadata !== "undefined") {
      navigator.mediaSession.metadata = new MediaMetadata({ title: refLabel(r.s, r.a), artist: o.reciter.name, album: surahMeta(r.s).name });
    }
  }, []);
  const firstPhase = (i: number): Phase => {
    const o = opts.current;
    const r = o.refs[i];
    return i === 0 && r && r.a === 1 && o.s.basmala && needsBasmala(r.s) ? "basmala" : "ayah";
  };
  const startAt = useCallback(
    (i: number, keepRound = false) => {
      clearTimer();
      pos.current = { i, rep: 1, round: keepRound ? pos.current.round : 1, phase: "ayah" };
      setStarted(true);
      load(i, firstPhase(i));
    },
    [load], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const after = (fn: () => void) => {
    const g = opts.current.s.gap;
    if (g <= 0) return fn();
    pending.current = fn;
    timer.current = window.setTimeout(() => {
      timer.current = null;
      pending.current = null;
      fn();
    }, g * 1000);
  };
  const stop = () => {
    clearTimer();
    audio.current?.pause();
    if (audio.current) audio.current.currentTime = 0;
    setStarted(false);
    setPlaying(false);
    pos.current = { i: 0, rep: 1, round: 1, phase: "ayah" };
    sync();
  };
  const onEnded = () => {
    const o = opts.current;
    const p = pos.current;
    if (p.phase === "basmala") return load(p.i, "ayah");
    if (p.rep < o.s.repeat) {
      p.rep++;
      return after(() => load(p.i, "ayah"));
    }
    if (p.i + 1 < o.refs.length) {
      p.i++;
      p.rep = 1;
      return after(() => load(p.i, "ayah"));
    }
    if (p.round < o.s.rounds) {
      p.round++;
      p.i = 0;
      p.rep = 1;
      return after(() => load(0, firstPhase(0)));
    }
    setStarted(false);
    setPlaying(false);
    pos.current = { i: 0, rep: 1, round: 1, phase: "ayah" };
  };
  const endedRef = useRef(onEnded);
  endedRef.current = onEnded;

  useEffect(() => {
    const el = new Audio();
    el.preload = "auto";
    audio.current = el;
    const p = new Audio();
    p.preload = "auto";
    pre.current = p;
    const on = (ev: string, fn: () => void) => el.addEventListener(ev, fn);
    on("play", () => setPlaying(true));
    on("pause", () => setPlaying(false));
    on("waiting", () => setBuffering(true));
    on("playing", () => setBuffering(false));
    on("canplay", () => setBuffering(false));
    on("ended", () => endedRef.current());
    on("error", () => {
      if (!el.getAttribute("src") && !el.src) return;
      setErr("audio");
      setPlaying(false);
    });
    return () => {
      el.pause();
      el.removeAttribute("src");
      p.removeAttribute("src");
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
  }, []);

  const toggle = useCallback(() => {
    const el = audio.current;
    if (!el) return;
    if (!started) return startAt(Math.min(idx, opts.current.refs.length - 1));
    if (pending.current) {
      // paused during the gap between ayahs: resume runs the next step now; pressing again pauses
      const fn = pending.current;
      clearTimer();
      return fn();
    }
    if (el.paused) el.play().catch((e: Error) => setErr(e.message));
    else el.pause();
  }, [started, idx, startAt]);
  const skip = (d: number) => {
    const i = Math.max(0, Math.min(refs.length - 1, pos.current.i + d));
    startAt(i, true);
  };

  // media keys / lock screen
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    const h: [MediaSessionAction, MediaSessionActionHandler][] = [
      ["play", () => toggle()],
      ["pause", () => audio.current?.pause()],
      ["nexttrack", () => skip(1)],
      ["previoustrack", () => skip(-1)],
    ];
    for (const [a, fn] of h) {
      try {
        ms.setActionHandler(a, fn);
      } catch {
        /* unsupported action */
      }
    }
  });
  // Space toggles play when focus is not on a control.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.key !== " " || e.ctrlKey || e.metaKey || e.altKey || (el && el.closest("input, textarea, button, a, [role=slider], [role=listbox], [contenteditable=true]"))) return;
      e.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);
  // live speed, reciter change reloads the current ayah, range change stops
  useEffect(() => {
    if (audio.current) audio.current.playbackRate = +s.rate;
  }, [s.rate]);
  useEffect(() => {
    if (started) load(pos.current.i, pos.current.phase);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reciter.folder]);
  useEffect(() => {
    stop();
    setIdx(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.s, from, to]);
  useEffect(() => {
    if (!s.follow || !started) return;
    const el = listRef.current?.querySelector<HTMLElement>(phase === "basmala" ? "[data-basmala]" : `[data-ref="${refs[idx] ? refKey(refs[idx]) : ""}"]`);
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.top < 80 || r.bottom > window.innerHeight - 120) el.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [idx, phase, started, s.follow, refs]);

  const style = { "--ar": font } as CSSProperties;
  const cur = refs[idx];
  const status = started && cur ? (phase === "basmala" ? t.statusBasmala : fmt(t.status, { ref: refLabel(cur.s, cur.a), n: num(idx + 1, lang), total: num(refs.length, lang) })) : t.ready;
  const repInfo = started && phase === "ayah" && (s.repeat > 1 || s.rounds > 1) ? fmt(t.repInfo, { rep: num(rep, lang), repeat: num(s.repeat, lang), round: num(round, lang), rounds: num(s.rounds, lang) }) : "";
  const showBasmala = from === 1 && needsBasmala(s.s);
  const basmalaText = showBasmala && doc ? splitBasmala(s.s, 1, doc.ar[0]).basmala : null;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start [&_[lang=ar]]:[font-family:var(--ar)]" style={style}>
      <div className="min-w-0 space-y-4">
        <div className="panel space-y-3">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
            <Select label={t.surah} value={String(s.s)} onChange={(v) => set({ s: +v, from: 1, to: ayahCount(+v) })} options={surahOptions(t, lang)} searchable />
            <NumberField label={t.from} value={from} onChange={(v) => v !== null && set({ from: v, to: Math.max(v, to) })} min={1} max={count} />
            <NumberField label={t.to} value={to} onChange={(v) => v !== null && set({ to: v })} min={from} max={count} />
          </div>
          <Select label={t.reciter} value={reciter.id} onChange={(v) => set({ reciter: v })} options={RECITERS.map((r) => ({ value: r.id, label: r.name, description: t[`style_${r.style}`] }))} />
        </div>

        <div className="panel sticky top-16 z-10 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="primary" className="gap-2" onClick={toggle} aria-label={playing ? t.pause : t.play}>
              {playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
              {playing ? t.pause : started ? t.resume : t.play}
            </Button>
            <IconButton variant="secondary" label={t.prevAyah} disabled={!started || idx <= 0} onClick={() => skip(-1)}>
              <SkipForward size={16} className="rotate-180 rtl:rotate-0" />
            </IconButton>
            <IconButton variant="secondary" label={t.nextAyah} disabled={!started || idx >= refs.length - 1} onClick={() => skip(1)}>
              <SkipForward size={16} className="rtl:rotate-180" />
            </IconButton>
            <IconButton variant="secondary" label={t.stop} disabled={!started} onClick={stop}>
              <StopCircle size={16} />
            </IconButton>
            <Segmented label={t.speed} value={s.rate} onChange={(v) => set({ rate: v })} options={RATES.map((r) => ({ value: r, label: `${r}x` }))} />
          </div>
          <div className="text-sm" aria-live="polite">
            <p className="font-medium text-text-primary">{status}</p>
            {repInfo && <p className="text-xs text-text-tertiary">{repInfo}</p>}
            {buffering && playing && <p className="text-xs text-text-tertiary">{t.buffering}</p>}
            {err && <p className="text-sm text-semantic-error">{t.audioError}</p>}
          </div>
        </div>

        <section className="panel space-y-3" aria-busy={!ready && !error} style={{ fontSize: `${s.size}px` }}>
          {error && <p className="text-sm text-semantic-error">{fmt(t.loadError, { e: error })}</p>}
          {!ready && !error && <div className="h-64 skeleton rounded-xl" />}
          {ready && doc && (
            <ol ref={listRef} className="space-y-2">
              {basmalaText && (
                <li data-basmala className={cn("rounded-xl px-2 transition-colors", started && phase === "basmala" && "bg-brand-primary-light")} aria-current={started && phase === "basmala" ? "true" : undefined}>
                  <Basmala text={basmalaText} />
                </li>
              )}
              {refs.map((r, i) => {
                const on = started && phase === "ayah" && i === idx;
                const text = splitBasmala(r.s, r.a, doc.ar[r.a - 1] ?? "").rest;
                return (
                  <li key={r.a} data-ref={refKey(r)} aria-current={on ? "true" : undefined}>
                    <button
                      type="button"
                      onClick={() => startAt(i)}
                      className={cn("w-full space-y-1 rounded-xl border px-3 py-2 text-start outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand-primary", on ? "border-brand-primary bg-brand-primary-light" : "border-transparent hover:bg-surface-section")}
                      aria-label={fmt(t.playFrom, { ref: refLabel(r.s, r.a) })}
                    >
                      <span lang="ar" dir="rtl" className="block leading-[2.2] text-text-primary [overflow-wrap:anywhere]">
                        {text}
                        <AyahMark a={r.a} />
                      </span>
                      {s.tr && doc.tr?.[r.a - 1] && (
                        <span lang={trDef?.lang} dir={trDef?.dir} className="block text-sm leading-relaxed text-text-secondary" style={{ fontSize: "0.875rem", ...trFont(trDef?.lang) }}>
                          {doc.tr[r.a - 1]}
                        </span>
                      )}
                    </button>
                    {s.tr && doc.tr?.[r.a - 1] && <TrNotes tr={trDef} notes={doc.notes?.[r.a - 1]} t={t} className="px-3" />}
                  </li>
                );
              })}
            </ol>
          )}
          <div style={{ fontSize: "1rem" }}>
            <Sources ar={doc?.arDoc} tr={s.tr ? doc?.trDoc : null} t={t}>
              <p className="text-xs text-text-tertiary">{fmt(t.audioSource, { host: AUDIO_HOST, name: reciter.name })}</p>
            </Sources>
          </div>
        </section>
        <Note icon={<Globe size={15} />}>{fmt(t.audioNote, { host: AUDIO_HOST })}</Note>
      </div>

      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.repeatGroup}>
          <NumberField label={t.repeat} hint={t.repeatHint} value={s.repeat} onChange={(v) => v !== null && set({ repeat: Math.max(1, Math.min(50, v)) })} min={1} max={50} suffix="x" />
          <NumberField label={t.rounds} hint={t.roundsHint} value={s.rounds} onChange={(v) => v !== null && set({ rounds: Math.max(1, Math.min(99, v)) })} min={1} max={99} suffix="x" />
          <NumberField label={t.gap} hint={t.gapHint} value={s.gap} onChange={(v) => v !== null && set({ gap: Math.max(0, Math.min(30, v)) })} min={0} max={30} suffix="s" />
        </Group>
        <Group title={t.display}>
          <Toggle label={t.basmala} hint={t.basmalaHint} v={s.basmala} set={(v) => set({ basmala: v })} />
          <Toggle label={t.follow} v={s.follow} set={(v) => set({ follow: v })} />
          <Toggle label={t.showTr} hint={trDef ? trDef.name : undefined} v={s.tr} set={(v) => set({ tr: v })} />
          {s.tr && (
            <Select label={t.translation} value={trDef ? trDef.id : ""} onChange={(v) => set({ trId: v })} options={translations.map((x) => ({ value: x.id, label: x.name, description: `${x.lang} · ${x.license}` }))} />
          )}
          <Slider label={t.size} value={s.size} onChange={(v) => set({ size: v })} min={18} max={56} step={2} showValue formatValue={(v) => `${v}px`} />
        </Group>
        <div className="flex flex-wrap gap-2">
          <a href={toolLink("quran", `?s=${s.s}&a=${from}`)} className="inline-flex items-center gap-1.5 text-sm text-brand-primary underline-offset-2 hover:underline">
            <BookOpen size={14} aria-hidden="true" />
            {t.openReader}
          </a>
          <a href={toolLink("quran-memorization", `?s=${s.s}&a=${from}`)} className="inline-flex items-center gap-1.5 text-sm text-brand-primary underline-offset-2 hover:underline">
            <Repeat size={14} aria-hidden="true" />
            {t.openHifz}
          </a>
        </div>
      </SettingsPanel>
    </div>
  );
}

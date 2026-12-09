"use client";
// Teleprompter: paste a script and read it as it scrolls. Speed, size, margins, mirror and flip for glass rigs,
// countdown, focus line, keyboard and presentation-clicker control, a remote in a second window, optional
// voice-follow scrolling, fullscreen, and scripts saved in this browser. Research and spec:
// memory/discovery/tool-research/teleprompter.md (private repo).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { Textarea } from "@/components/ui/Textarea";
import { ValueSlider } from "@/components/ui/ValueSlider";
import { ChevronDown, ChevronUp, ExternalLink, Maximize, Mic, MicOff, Minimize, Minus, Pause, Play, Plus, RotateCcw, Save, Trash2 } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Check, MoreOptions, ProgressBar, fmt, useUrlState, type ToolProps } from "./kit";
import { matchSpoken, tokenize } from "./_kit-audio/follow";
import { typingTarget } from "./_kit-audio/ui";

type Saved = { id: string; title: string; text: string; updated: number };
type Theme = "dark" | "light";
const STORE = "nifkit:teleprompter:scripts";
const DRAFT = "nifkit:teleprompter:draft";
const CHANNEL = "nifkit-teleprompter";
type RemoteCmd = "toggle" | "slower" | "faster" | "back" | "forward" | "restart" | "bigger" | "smaller";

type SpeechRec = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};
const speechCtor = (): (new () => SpeechRec) | null => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

const fmtClock = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, Math.floor(s % 60))).padStart(2, "0")}`;

export default function Teleprompter({ t, c }: ToolProps) {
  const [remote, setRemote] = useState(false);
  const [text, setText] = useState(t.sample);
  const [title, setTitle] = useState("");
  const [saved, setSaved] = useState<Saved[]>([]);
  const [savedId, setSavedId] = useState("");
  const [speed, setSpeed] = useState(4);
  const [size, setSize] = useState(48);
  const [margin, setMargin] = useState(10);
  const [lineHeight, setLineHeight] = useState(1.5);
  const [mirror, setMirror] = useState(false);
  const [flip, setFlip] = useState(false);
  const [countdown, setCountdown] = useState(3);
  const [focusLine, setFocusLine] = useState(true);
  const [theme, setTheme] = useState<Theme>("dark");
  const [follow, setFollow] = useState(false);
  const [lang, setLang] = useState("");

  const [playing, setPlaying] = useState(false);
  const [count, setCount] = useState(0);
  const [progress, setProgress] = useState(0);
  const [full, setFull] = useState(false);
  const [pseudoFull, setPseudoFull] = useState(false);
  const [voiceErr, setVoiceErr] = useState("");
  const [listening, setListening] = useState(false);

  useUrlState({
    remote: { value: remote, set: setRemote, default: false },
    speed: { value: speed, set: (v: number) => setSpeed(Math.max(1, Math.min(20, v))), default: 4 },
    size: { value: size, set: (v: number) => setSize(Math.max(20, Math.min(140, v))), default: 48 },
    margin: { value: margin, set: (v: number) => setMargin(Math.max(0, Math.min(35, v))), default: 10 },
    mirror: { value: mirror, set: setMirror, default: false },
    flip: { value: flip, set: setFlip, default: false },
    theme: { value: theme, set: (v: string) => (v === "light" || v === "dark" ? setTheme(v) : undefined), default: "dark" },
  });

  /* -------------------------------------------------------- storage */

  useEffect(() => {
    try {
      const list = JSON.parse(localStorage.getItem(STORE) || "[]");
      if (Array.isArray(list)) setSaved(list.filter((x) => x && typeof x.text === "string"));
      const d = localStorage.getItem(DRAFT);
      if (d) {
        const v = JSON.parse(d);
        if (typeof v.text === "string" && v.text.trim()) {
          setText(v.text);
          setTitle(typeof v.title === "string" ? v.title : "");
          setSavedId(typeof v.id === "string" ? v.id : "");
        }
      }
    } catch {
      /* storage blocked: start fresh */
    }
  }, []);
  useEffect(() => {
    const id = window.setTimeout(() => {
      try {
        localStorage.setItem(DRAFT, JSON.stringify({ text, title, id: savedId }));
      } catch {
        /* */
      }
    }, 400);
    return () => clearTimeout(id);
  }, [text, title, savedId]);
  const persist = (list: Saved[]) => {
    setSaved(list);
    try {
      localStorage.setItem(STORE, JSON.stringify(list));
    } catch {
      /* */
    }
  };
  const save = () => {
    const name = title.trim() || text.trim().split(/\n/)[0].slice(0, 40) || t.untitled;
    const id = savedId || `s${Date.now().toString(36)}`;
    const item: Saved = { id, title: name, text, updated: Date.now() };
    persist([item, ...saved.filter((s) => s.id !== id)].slice(0, 50));
    setSavedId(id);
    setTitle(name);
  };
  const open = (id: string) => {
    const s = saved.find((x) => x.id === id);
    if (!s) return;
    setSavedId(id);
    setTitle(s.title);
    setText(s.text);
    reset();
  };
  const fresh = () => {
    setSavedId("");
    setTitle("");
    setText("");
    reset();
  };
  const remove = () => {
    persist(saved.filter((s) => s.id !== savedId));
    setSavedId("");
  };

  /* ------------------------------------------------------- scrolling */

  const stage = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const offset = useRef(0);
  const target = useRef<number | null>(null); // voice-follow target offset
  const raf = useRef(0);
  const running = useRef(false);
  const cfg = useRef({ speed, size });
  cfg.current = { speed, size };

  const maxOffset = () => {
    const st = stage.current;
    const ct = content.current;
    if (!st || !ct) return 0;
    return Math.max(0, ct.scrollHeight - st.clientHeight);
  };
  const apply = useCallback(() => {
    if (content.current) content.current.style.transform = `translate3d(0, ${-offset.current}px, 0)`;
  }, []);
  const lastProgress = useRef(0);
  const report = () => {
    const now = performance.now();
    if (now - lastProgress.current < 200) return;
    lastProgress.current = now;
    const m = maxOffset();
    setProgress(m ? offset.current / m : 0);
  };
  const seek = (px: number) => {
    offset.current = Math.max(0, Math.min(maxOffset(), px));
    target.current = null;
    apply();
    report();
  };
  const reset = () => {
    stopPlay();
    seek(0);
    setProgress(0);
  };

  const pxPerSec = (sp: number, fs: number) => sp * fs * 0.09;

  const loop = useCallback((prev: number) => {
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - prev) / 1000);
      prev = now;
      const m = maxOffset();
      if (target.current != null) {
        // Voice follow: ease towards the spoken position instead of constant speed.
        const d = target.current - offset.current;
        offset.current += d * Math.min(1, dt * 4);
      } else offset.current += pxPerSec(cfg.current.speed, cfg.current.size) * dt;
      if (offset.current >= m) {
        offset.current = m;
        apply();
        report();
        running.current = false;
        setPlaying(false);
        return;
      }
      apply();
      report();
      raf.current = requestAnimationFrame(tick);
    };
    cancelAnimationFrame(raf.current);
    running.current = true;
    raf.current = requestAnimationFrame(tick);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const wake = useRef<{ release: () => Promise<void> } | null>(null);
  const holdScreen = async (on: boolean) => {
    try {
      const nav = navigator as Navigator & { wakeLock?: { request: (k: "screen") => Promise<{ release: () => Promise<void> }> } };
      if (on && nav.wakeLock && !wake.current) wake.current = await nav.wakeLock.request("screen");
      if (!on && wake.current) {
        await wake.current.release();
        wake.current = null;
      }
    } catch {
      /* not allowed: fine */
    }
  };

  const countTimer = useRef(0);
  const stopPlay = useCallback(() => {
    cancelAnimationFrame(raf.current);
    running.current = false;
    clearInterval(countTimer.current);
    setCount(0);
    setPlaying(false);
    void holdScreen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const startPlay = useCallback(
    (withCountdown = true) => {
      cancelAnimationFrame(raf.current);
      clearInterval(countTimer.current);
      if (offset.current >= maxOffset() - 1) seek(0);
      setPlaying(true);
      void holdScreen(true);
      const go = () => loop(performance.now());
      if (withCountdown && countdown > 0) {
        let n = countdown;
        setCount(n);
        countTimer.current = window.setInterval(() => {
          n -= 1;
          setCount(n);
          if (n <= 0) {
            clearInterval(countTimer.current);
            go();
          }
        }, 1000);
      } else go();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [countdown, loop],
  );
  const toggle = useCallback(() => (playing ? stopPlay() : startPlay(offset.current < 4)), [playing, startPlay, stopPlay]);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  // Re-measure when the layout changes (size, margins, text): keep the same relative place.
  useEffect(() => {
    const m = maxOffset();
    if (offset.current > m) seek(m);
    report();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, margin, lineHeight, text, full, pseudoFull]);

  const lineStep = () => size * lineHeight * 3;
  const command = useCallback(
    (cmd: RemoteCmd) => {
      if (cmd === "toggle") toggle();
      else if (cmd === "slower") setSpeed((s) => Math.max(1, s - 1));
      else if (cmd === "faster") setSpeed((s) => Math.min(20, s + 1));
      else if (cmd === "back") seek(offset.current - lineStep());
      else if (cmd === "forward") seek(offset.current + lineStep());
      else if (cmd === "restart") reset();
      else if (cmd === "bigger") setSize((s) => Math.min(140, s + 4));
      else if (cmd === "smaller") setSize((s) => Math.max(20, s - 4));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [toggle, size, lineHeight],
  );

  /* -------------------------------------------------- keys & clicker */

  useEffect(() => {
    if (remote) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typingTarget(e)) return;
      const inButton = !!(e.target as HTMLElement).closest("button,[role=radiogroup],[role=switch]");
      const k = e.key;
      let cmd: RemoteCmd | null = null;
      if ((k === " " || k === "Enter") && !inButton) cmd = "toggle";
      else if (k === "b" || k === "B" || k === "." || k === "F5") cmd = "toggle"; // clicker "blank screen" / "start show" keys
      else if (k === "ArrowUp") cmd = "slower";
      else if (k === "ArrowDown") cmd = "faster";
      else if (k === "PageDown" || (k === "ArrowRight" && !inButton)) cmd = "forward";
      else if (k === "PageUp" || (k === "ArrowLeft" && !inButton)) cmd = "back";
      else if (k === "Home") cmd = "restart";
      else if (k === "+" || k === "=") cmd = "bigger";
      else if (k === "-" || k === "_") cmd = "smaller";
      else if (k === "m" || k === "M") {
        setMirror((v) => !v);
        e.preventDefault();
        return;
      } else if (k === "f" || k === "F") {
        void toggleFull();
        e.preventDefault();
        return;
      } else if (k === "Escape" && pseudoFull) {
        setPseudoFull(false);
        return;
      }
      if (!cmd) return;
      e.preventDefault();
      command(cmd);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remote, command, pseudoFull]);

  // Remote control from another window or tab of this browser.
  useEffect(() => {
    if (remote || typeof BroadcastChannel !== "function") return;
    const ch = new BroadcastChannel(CHANNEL);
    ch.onmessage = (e: MessageEvent<RemoteCmd>) => command(e.data);
    return () => ch.close();
  }, [remote, command]);

  /* ------------------------------------------------------- fullscreen */

  const box = useRef<HTMLDivElement>(null);
  const toggleFull = async () => {
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => undefined);
      return;
    }
    if (pseudoFull) {
      setPseudoFull(false);
      return;
    }
    const el = box.current;
    if (el?.requestFullscreen) {
      try {
        await el.requestFullscreen();
        return;
      } catch {
        /* fall through to the in-page version */
      }
    }
    setPseudoFull(true);
  };
  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);

  /* ---------------------------------------------------- voice follow */

  const words = useMemo(() => tokenize(text), [text]);
  const spokenAt = useRef(0);
  const [spokenIdx, setSpokenIdx] = useState(-1);
  const rec = useRef<SpeechRec | null>(null);
  const followOn = useRef(false);
  const [hasSpeech, setHasSpeech] = useState(false);
  useEffect(() => setHasSpeech(speechCtor() != null), []);

  const stopVoice = useCallback(() => {
    followOn.current = false;
    rec.current?.stop();
    rec.current = null;
    setListening(false);
    target.current = null;
  }, []);
  const startVoice = () => {
    const Ctor = speechCtor();
    setVoiceErr("");
    if (!Ctor) {
      setVoiceErr(t.voiceUnsupported);
      setFollow(false);
      return;
    }
    const r = new Ctor();
    r.continuous = true;
    r.interimResults = true;
    r.lang = lang || document.documentElement.lang || navigator.language || "en-US";
    r.onresult = (e) => {
      let heard = "";
      for (let i = Math.max(0, e.resultIndex - 1); i < e.results.length; i++) heard += " " + e.results[i][0].transcript;
      const idx = matchSpoken(words, heard, spokenAt.current);
      if (idx > spokenAt.current || (idx >= 0 && spokenAt.current === 0)) {
        spokenAt.current = idx;
        setSpokenIdx(idx);
        const el = content.current?.querySelector<HTMLElement>(`[data-w="${idx}"]`);
        const st = stage.current;
        if (el && st) {
          const focusY = st.clientHeight * 0.33;
          target.current = Math.max(0, Math.min(maxOffset(), el.offsetTop - focusY + size * 0.5));
          if (!running.current) {
            setPlaying(true);
            loop(performance.now());
          }
        }
      }
    };
    r.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") setVoiceErr(t.voiceDenied);
      else if (e.error === "network") setVoiceErr(t.voiceNetwork);
      else if (e.error !== "no-speech" && e.error !== "aborted") setVoiceErr(fmt(t.voiceError, { code: e.error }));
    };
    r.onend = () => {
      // Browsers stop recognition after a pause; restart while follow is on.
      if (followOn.current) {
        try {
          r.start();
        } catch {
          stopVoice();
        }
      }
    };
    try {
      r.start();
      rec.current = r;
      followOn.current = true;
      setListening(true);
    } catch {
      setVoiceErr(t.voiceUnsupported);
    }
  };
  useEffect(() => {
    if (follow && !remote) {
      spokenAt.current = 0;
      setSpokenIdx(-1);
      startVoice();
    } else stopVoice();
    return stopVoice;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [follow, remote, words]);

  /* ------------------------------------------------------------ main */

  const totalSecs = useMemo(() => {
    const st = stage.current;
    const ct = content.current;
    if (!st || !ct) return 0;
    return maxOffset() / pxPerSec(speed, size);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speed, size, margin, lineHeight, text, progress === 0]);
  const wordCount = words.length;
  const isFull = full || pseudoFull;
  const dark = theme === "dark";
  const paragraphs = useMemo(() => {
    // Words with their global index, grouped by line, for voice follow highlighting.
    let k = 0;
    return text.split("\n").map((line) => line.split(/(\s+)/).map((part) => (/\S/.test(part) && tokenize(part).length ? { w: part, i: k++ } : { w: part, i: -1 })));
  }, [text]);

  /* ------------------------------------------------------------ remote */

  const send = (cmd: RemoteCmd) => {
    try {
      const ch = new BroadcastChannel(CHANNEL);
      ch.postMessage(cmd);
      ch.close();
    } catch {
      /* unsupported */
    }
  };
  if (remote) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-text-secondary">{t.remoteIntro}</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Button variant="primary" size="lg" className="col-span-2 h-24 text-lg sm:col-span-3" onClick={() => send("toggle")}>
            <Play size={20} aria-hidden="true" />
            {t.remoteToggle}
          </Button>
          <Button variant="secondary" size="lg" className="h-16" onClick={() => send("back")}>
            <ChevronUp size={18} aria-hidden="true" />
            {t.back}
          </Button>
          <Button variant="secondary" size="lg" className="h-16" onClick={() => send("forward")}>
            <ChevronDown size={18} aria-hidden="true" />
            {t.forward}
          </Button>
          <Button variant="secondary" size="lg" className="h-16" onClick={() => send("slower")}>
            <Minus size={18} aria-hidden="true" />
            {t.slower}
          </Button>
          <Button variant="secondary" size="lg" className="h-16" onClick={() => send("faster")}>
            <Plus size={18} aria-hidden="true" />
            {t.faster}
          </Button>
          <Button variant="secondary" size="lg" className="h-16" onClick={() => send("smaller")}>
            {t.smaller}
          </Button>
          <Button variant="secondary" size="lg" className="h-16" onClick={() => send("bigger")}>
            {t.bigger}
          </Button>
          <Button variant="ghost" size="lg" className="col-span-2 sm:col-span-3" onClick={() => send("restart")}>
            <RotateCcw size={18} aria-hidden="true" />
            {t.restart}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div
        ref={box}
        className={cn(
          "relative overflow-hidden rounded-2xl border border-border",
          dark ? "bg-neutral-950 text-white" : "bg-white text-neutral-900",
          isFull ? "rounded-none border-0" : "",
          pseudoFull && "fixed inset-0 z-[100]",
        )}
      >
        <div ref={stage} className={cn("relative overflow-hidden", isFull ? "h-[100dvh]" : "h-[60vh] min-h-80")} style={{ transform: `${mirror ? "scaleX(-1)" : ""} ${flip ? "scaleY(-1)" : ""}`.trim() || undefined }} onWheel={(e) => seek(offset.current + e.deltaY)}>
          <div
            ref={content}
            dir="auto"
            className="whitespace-pre-wrap break-words font-medium will-change-transform"
            style={{ fontSize: size, lineHeight, paddingInline: `${margin}%`, paddingTop: "33%", paddingBottom: "70vh" }}
          >
            {text.trim() ? (
              paragraphs.map((line, li) => (
                <div key={li}>
                  {line.map((p, j) =>
                    p.i < 0 ? (
                      <span key={j}>{p.w}</span>
                    ) : (
                      <span key={j} data-w={p.i} className={cn(follow && p.i <= spokenIdx && "opacity-40")}>
                        {p.w}
                      </span>
                    ),
                  )}
                  {line.length === 1 && !line[0].w && <br />}
                </div>
              ))
            ) : (
              <span className="opacity-50">{t.emptyScript}</span>
            )}
          </div>
          {focusLine && (
            <>
              <div aria-hidden="true" className={cn("pointer-events-none absolute inset-x-0 top-0 h-[24%] bg-gradient-to-b", dark ? "from-neutral-950" : "from-white", "to-transparent")} />
              <div aria-hidden="true" className={cn("pointer-events-none absolute inset-x-0 bottom-0 h-[35%] bg-gradient-to-t", dark ? "from-neutral-950" : "from-white", "to-transparent")} />
              <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-[33%] flex items-center">
                <span className="h-0 w-0 border-y-[10px] border-s-[14px] border-y-transparent border-s-red-500" />
                <span className="h-px flex-1 bg-red-500/50" />
                <span className="h-0 w-0 border-y-[10px] border-e-[14px] border-y-transparent border-e-red-500" />
              </div>
            </>
          )}
        </div>
        {count > 0 && (
          <div className="absolute inset-0 grid place-items-center bg-black/40" aria-live="assertive">
            <span className="text-[120px] font-bold leading-none text-white tabular-nums">{count}</span>
          </div>
        )}
        <div className={cn("absolute bottom-3 end-3 flex items-center gap-1.5", isFull && !playing ? "" : isFull ? "opacity-0 transition-opacity hover:opacity-100 focus-within:opacity-100" : "")}>
          {isFull && (
            <IconButton label={playing ? t.pause : t.start} variant="secondary" onClick={toggle}>
              {playing ? <Pause /> : <Play />}
            </IconButton>
          )}
          <IconButton label={isFull ? t.exitFullscreen : t.fullscreen} variant="secondary" onClick={toggleFull}>
            {isFull ? <Minimize /> : <Maximize />}
          </IconButton>
        </div>
      </div>

      <div className="panel space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" onClick={toggle} disabled={!text.trim()}>
            {playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
            {playing ? t.pause : offset.current > 4 ? t.resume : t.start}
          </Button>
          <IconButton label={t.restart} variant="secondary" onClick={reset}>
            <RotateCcw />
          </IconButton>
          <IconButton label={t.back} variant="secondary" onClick={() => command("back")}>
            <ChevronUp />
          </IconButton>
          <IconButton label={t.forward} variant="secondary" onClick={() => command("forward")}>
            <ChevronDown />
          </IconButton>
          <div className="min-w-48 flex-1">
            <ValueSlider label={t.speed} value={speed} onChange={setSpeed} min={1} max={20} step={1} size="compact" defaultValue={4} />
          </div>
          <div className="min-w-48 flex-1">
            <ValueSlider label={t.textSize} value={size} onChange={setSize} min={20} max={140} step={2} unit=" px" size="compact" defaultValue={48} />
          </div>
        </div>
        <ProgressBar value={progress} ariaLabel={t.progress} valueLabel={totalSecs ? `${fmtClock(progress * totalSecs)} / ${fmtClock(totalSecs)}` : undefined} size="sm" />
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Switch checked={mirror} onChange={setMirror} label={t.mirror} size="sm" />
          <Switch checked={flip} onChange={setFlip} label={t.flip} size="sm" />
          <Switch checked={follow} onChange={setFollow} label={t.voiceFollow} size="sm" disabled={!hasSpeech} />
          {listening && (
            <span className="flex items-center gap-1 text-xs font-medium text-semantic-success">
              <Mic size={14} aria-hidden="true" />
              {t.listening}
            </span>
          )}
          {!hasSpeech && (
            <span className="flex items-center gap-1 text-xs text-text-tertiary">
              <MicOff size={14} aria-hidden="true" />
              {t.voiceUnsupportedShort}
            </span>
          )}
        </div>
        {voiceErr && <p className="text-[13px] text-semantic-error">{voiceErr}</p>}
        {follow && !voiceErr && <p className="text-[13px] text-text-secondary">{t.voiceNote}</p>}
      </div>

      <div className="panel space-y-3">
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-48 flex-1">
            <Input label={t.title} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t.untitled} dir="auto" />
          </div>
          {saved.length > 0 && <Select label={t.savedScripts} value={savedId} onChange={open} options={saved.map((s) => ({ value: s.id, label: s.title }))} placeholder={t.pickScript} containerClassName="w-56" />}
          <Button variant="secondary" onClick={save} disabled={!text.trim()}>
            <Save size={16} aria-hidden="true" />
            {savedId ? t.saveChanges : t.save}
          </Button>
          <Button variant="ghost" onClick={fresh}>
            <Plus size={16} aria-hidden="true" />
            {t.newScript}
          </Button>
          {savedId && (
            <IconButton label={t.deleteScript} variant="danger" onClick={remove}>
              <Trash2 />
            </IconButton>
          )}
        </div>
        <Textarea label={t.script} value={text} onChange={(e) => setText(e.target.value)} rows={8} dir="auto" placeholder={t.scriptPlaceholder} />
        <p className="text-[13px] text-text-secondary" aria-live="polite">
          {fmt(t.scriptStats, { words: wordCount, mins: Math.max(1, Math.round(wordCount / 140)) })}
        </p>
      </div>

      <MoreOptions c={c}>
        <div className="grid gap-4 sm:grid-cols-2">
          <ValueSlider label={t.margins} value={margin} onChange={setMargin} min={0} max={35} step={1} unit="%" defaultValue={10} />
          <ValueSlider label={t.lineSpacing} value={lineHeight} onChange={setLineHeight} min={1} max={2.4} step={0.1} defaultValue={1.5} />
          <ValueSlider label={t.countdown} value={countdown} onChange={setCountdown} min={0} max={10} step={1} unit=" s" defaultValue={3} />
          <Select
            label={t.colours}
            value={theme}
            onChange={(v) => setTheme(v as Theme)}
            options={[
              { value: "dark", label: t.themeDark },
              { value: "light", label: t.themeLight },
            ]}
          />
          {hasSpeech && <Input label={t.voiceLang} value={lang} onChange={(e) => setLang(e.target.value)} placeholder="en-US" dir="ltr" />}
        </div>
        <Check label={t.focusLine} v={focusLine} set={setFocusLine} />
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" size="sm" onClick={() => window.open(`${window.location.pathname}?remote=1`, "nifkit-prompter-remote", "width=420,height=640")}>
            <ExternalLink size={14} aria-hidden="true" />
            {t.openRemote}
          </Button>
          <span className="text-[13px] text-text-secondary">{t.remoteHint}</span>
        </div>
        {hasSpeech && <p className="text-[13px] text-text-secondary">{t.voiceLangHint}</p>}
        <p className="text-[13px] text-text-secondary">{t.keysHelp}</p>
      </MoreOptions>
    </div>
  );
}

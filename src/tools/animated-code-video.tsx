"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Download, Pause, Play, RotateCcw } from "@/components/icons";
import { Check, Controls, ErrorText, PaneHeader, Stat, Stats, download, fmt, formatBytes, type ToolProps, MoreOptions } from "./kit";
import { LSeg, Sl } from "./_creator/ui";
import { CODE_THEMES, CODE_THEME_KEYS, GRADS, MONO, SANS, gradient, rr, slugify, type CodeTheme } from "./_creator/draw";
import { LANGS, guessLang, highlight } from "./_creator/highlight";

const SIZES: Record<string, [number, number]> = { landscape: [1280, 720], square: [1080, 1080], portrait: [720, 1280] };
const BGS = Object.keys(GRADS).filter((k) => GRADS[k]);
const MAX_TYPING = 80; // seconds; longer code types faster to fit
const PRE = 0.6; // seconds of blinking cursor before typing starts
const FPS = 30;

type Opts = { code: string; lang: string; theme: CodeTheme; bg: string; size: string; frame: "window" | "minimal"; title: string; cps: number; hold: number; lineNumbers: boolean; cursor: boolean };
type Glyph = { ch: string; color: string; line: number; col: number; at: number };
type Plan = { W: number; H: number; fs: number; cw: number; lh: number; glyphs: Glyph[]; lines: number; codeX: number; codeY: number; gutter: number; typing: number; duration: number; capped: boolean; win: [number, number, number, number]; bar: number };

/** Small deterministic jitter so typing does not look robotic. */
const jitter = (i: number) => 0.65 + (((i * 2654435761) >>> 0) % 1000) / 1430;

function plan(o: Opts): Plan {
  const [W, H] = SIZES[o.size];
  const src = o.code.replace(/\t/g, "  ").replace(/\s+$/, "");
  const toks = highlight(src, o.lang);
  const rawLines = src.split("\n");
  const nLines = Math.max(1, rawLines.length);
  const longest = Math.max(16, ...rawLines.map((l) => Array.from(l).length));
  const pad = Math.round(Math.min(W, H) * 0.07);
  const win: [number, number, number, number] = [pad, pad, W - pad * 2, H - pad * 2];
  const bar = o.frame === "window" ? Math.round(Math.min(W, H) * 0.075) : 0;
  const ip = Math.round(Math.min(W, H) * 0.045);
  const gutterChars = o.lineNumbers ? String(nLines).length + 2 : 0;
  // Fit the font to the longest line and the line count.
  const byW = (win[2] - ip * 2) / ((longest + gutterChars) * 0.61);
  const byH = (win[3] - bar - ip * 2) / (nLines * 1.5);
  const fs = Math.max(7, Math.min(Math.round(Math.min(W, H) / 22), Math.floor(Math.min(byW, byH))));
  const m = document.createElement("canvas").getContext("2d")!;
  m.font = `${fs}px ${MONO}`;
  const cw = m.measureText("M").width;
  const lh = Math.round(fs * 1.5);
  const gutter = gutterChars * cw;
  // Build glyphs with the time each one appears. Indentation appears with the first real character.
  const glyphs: Glyph[] = [];
  let tm = PRE, k = 0;
  const step = 1 / o.cps;
  toks.forEach((line, li) => {
    let col = 0, lead = true;
    for (const tk of line)
      for (const ch of Array.from(tk.v)) {
        if (lead && ch === " ") {
          glyphs.push({ ch, color: o.theme.fg, line: li, col: col++, at: -1 });
          continue;
        }
        lead = false;
        glyphs.push({ ch, color: o.theme[tk.t] ?? o.theme.fg, line: li, col: col++, at: tm });
        tm += step * jitter(k++) * (ch === " " ? 0.7 : 1);
      }
    tm += step * (line.length ? 1.6 : 0.8); // pause at the end of each line
  });
  // Leading spaces appear with the next real glyph on their line.
  for (let i = glyphs.length - 1, next = tm; i >= 0; i--) {
    if (glyphs[i].at < 0) glyphs[i].at = glyphs[i + 1] && glyphs[i + 1].line === glyphs[i].line ? glyphs[i + 1].at : next;
    else next = glyphs[i].at;
  }
  let typing = tm - PRE;
  const capped = typing > MAX_TYPING;
  if (capped) {
    const f = MAX_TYPING / typing;
    for (const g of glyphs) g.at = PRE + (g.at - PRE) * f;
    typing = MAX_TYPING;
  }
  const codeX = win[0] + ip;
  const codeY = win[1] + bar + ip;
  return { W, H, fs, cw, lh, glyphs, lines: nLines, codeX, codeY, gutter, typing, duration: PRE + typing + o.hold, capped, win, bar };
}

/** Draw the frame at time `t` (seconds). */
function drawFrame(ctx: CanvasRenderingContext2D, o: Opts, p: Plan, t: number) {
  const { W, H, win, bar, fs, cw, lh } = p;
  const th = o.theme;
  const g = GRADS[o.bg];
  ctx.fillStyle = g ? gradient(ctx, W, H, g[0], g[1]) : th.bg;
  ctx.fillRect(0, 0, W, H);
  // Window
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = Math.round(Math.min(W, H) * 0.04);
  ctx.shadowOffsetY = Math.round(Math.min(W, H) * 0.012);
  rr(ctx, win[0], win[1], win[2], win[3], Math.round(Math.min(W, H) * 0.018));
  ctx.fillStyle = th.bg;
  ctx.fill();
  ctx.restore();
  if (bar) {
    ctx.save();
    rr(ctx, win[0], win[1], win[2], win[3], Math.round(Math.min(W, H) * 0.018));
    ctx.clip();
    ctx.fillStyle = th.bar;
    ctx.fillRect(win[0], win[1], win[2], bar);
    ctx.restore();
    const r = bar * 0.14;
    ["#ff5f57", "#febc2e", "#28c840"].forEach((c, i) => {
      ctx.beginPath();
      ctx.arc(win[0] + bar * 0.55 + i * r * 3.4, win[1] + bar / 2, r, 0, Math.PI * 2);
      ctx.fillStyle = c;
      ctx.fill();
    });
    if (o.title) {
      ctx.fillStyle = th.title;
      ctx.font = `500 ${Math.round(bar * 0.4)}px ${SANS}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(o.title, W / 2, win[1] + bar / 2, win[2] * 0.6);
    }
  }
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.font = `${fs}px ${MONO}`;
  const base = (li: number) => p.codeY + li * lh + Math.round(fs * 1.08);
  // Line numbers for lines that have started.
  let shownLines = 0;
  let cx = p.codeX + p.gutter, cy = p.codeY, done = true;
  for (const gl of p.glyphs) {
    if (gl.at > t) {
      done = false;
      break;
    }
    shownLines = Math.max(shownLines, gl.line + 1);
    ctx.fillStyle = gl.color;
    ctx.fillText(gl.ch, p.codeX + p.gutter + gl.col * cw, base(gl.line));
    cx = p.codeX + p.gutter + (gl.col + 1) * cw;
    cy = p.codeY + gl.line * lh;
  }
  if (done) shownLines = p.lines;
  if (o.lineNumbers) {
    ctx.fillStyle = th.ln;
    ctx.textAlign = "right";
    for (let i = 0; i < Math.max(1, shownLines); i++) ctx.fillText(String(i + 1), p.codeX + p.gutter - cw * 1.5, base(i));
    ctx.textAlign = "left";
  }
  if (!p.glyphs.length || t < PRE) {
    cx = p.codeX + p.gutter;
    cy = p.codeY;
  }
  // Cursor: solid while typing, blinking while idle.
  const typing = t >= PRE && !done;
  if (o.cursor && (typing || Math.floor(t * 2) % 2 === 0)) {
    ctx.fillStyle = th.fg;
    ctx.globalAlpha = 0.85;
    ctx.fillRect(cx + 1, cy + Math.round(lh * 0.12), Math.max(2, Math.round(fs * 0.12)), Math.round(lh * 0.8));
    ctx.globalAlpha = 1;
  }
}

function pickMime() {
  if (typeof MediaRecorder === "undefined") return null;
  for (const m of ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4;codecs=avc1", "video/mp4"]) if (MediaRecorder.isTypeSupported(m)) return m;
  return null;
}

const SAMPLE = `async function getUser(id: string) {
  const res = await fetch(\`/api/users/\${id}\`);
  if (!res.ok) throw new Error("Not found");
  return res.json();
}

const user = await getUser("42");
console.log(user.name);`;

export default function AnimatedCodeVideo({ t, c }: ToolProps) {
  const [code, setCode] = useState(SAMPLE);
  const [lang, setLang] = useState("auto");
  const [theme, setTheme] = useState("midnight");
  const [bg, setBg] = useState("violet");
  const [size, setSize] = useState("landscape");
  const [frame, setFrame] = useState<"window" | "minimal">("window");
  const [title, setTitle] = useState("user.ts");
  const [cps, setCps] = useState(18);
  const [hold, setHold] = useState(2);
  const [lineNumbers, setLineNumbers] = useState(true);
  const [cursor, setCursor] = useState(true);
  const [gifW, setGifW] = useState("640");
  const [playing, setPlaying] = useState(true);
  const [job, setJob] = useState<null | { kind: "video" | "gif"; pct: number }>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const cancel = useRef(false);
  const view = useRef<HTMLCanvasElement>(null);
  const clock = useRef({ start: 0, at: 0 });

  const realLang = lang === "auto" ? guessLang(code) : lang;
  const o: Opts = useMemo(() => ({ code, lang: realLang, theme: CODE_THEMES[theme], bg, size, frame, title, cps, hold, lineNumbers, cursor }), [code, realLang, theme, bg, size, frame, title, cps, hold, lineNumbers, cursor]);
  const p = useMemo(() => (typeof document === "undefined" ? null : plan(o)), [o]);
  const mime = useMemo(() => (typeof window === "undefined" ? null : pickMime()), []);
  const base = slugify(title.replace(/\.[a-z0-9]+$/i, ""), "code");

  // Start paused on the final frame for people who prefer less motion.
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) setPlaying(false);
  }, []);

  // Live preview loop.
  useEffect(() => {
    const cv = view.current;
    if (!cv || !p) return;
    cv.width = p.W;
    cv.height = p.H;
    const ctx = cv.getContext("2d")!;
    if (!playing) {
      drawFrame(ctx, o, p, clock.current.at || p.duration);
      return;
    }
    clock.current.start = performance.now() - clock.current.at * 1000;
    let raf = 0;
    const tick = (now: number) => {
      const loop = p.duration + 0.4;
      const tt = ((now - clock.current.start) / 1000) % loop;
      clock.current.at = tt;
      drawFrame(ctx, o, p, Math.min(tt, p.duration));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [o, p, playing]);

  const restart = () => {
    clock.current.at = 0;
    clock.current.start = performance.now();
    setPlaying(true);
  };

  const recordVideo = async () => {
    if (!p || !mime) return;
    setErr(null);
    setSaved(null);
    cancel.current = false;
    setJob({ kind: "video", pct: 0 });
    try {
      const cv = document.createElement("canvas");
      cv.width = p.W;
      cv.height = p.H;
      const ctx = cv.getContext("2d")!;
      drawFrame(ctx, o, p, 0);
      const stream = cv.captureStream(FPS);
      const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6_000_000 });
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      const stopped = new Promise<void>((r) => (rec.onstop = () => r()));
      rec.start(250);
      const t0 = performance.now();
      await new Promise<void>((resolve) => {
        const id = setInterval(() => {
          const el = (performance.now() - t0) / 1000;
          drawFrame(ctx, o, p, Math.min(el, p.duration));
          setJob({ kind: "video", pct: Math.min(100, Math.round((el / p.duration) * 100)) });
          if (cancel.current || el >= p.duration + 0.15) {
            clearInterval(id);
            resolve();
          }
        }, 1000 / FPS);
      });
      rec.stop();
      await stopped;
      stream.getTracks().forEach((tr) => tr.stop());
      if (cancel.current) return;
      const type = mime.split(";")[0];
      const blob = new Blob(chunks, { type });
      const name = `${base}.${type === "video/mp4" ? "mp4" : "webm"}`;
      download(blob, name);
      setSaved(fmt(t.saved, { name, size: formatBytes(blob.size) }));
    } catch {
      setErr(c.error);
    } finally {
      setJob(null);
    }
  };

  const makeGif = async () => {
    if (!p) return;
    setErr(null);
    setSaved(null);
    cancel.current = false;
    setJob({ kind: "gif", pct: 0 });
    try {
      const { GIFEncoder, quantize, applyPalette } = await import("gifenc");
      const scale = gifW === "full" ? 1 : Math.min(1, +gifW / p.W);
      const w = Math.round(p.W * scale), h = Math.round(p.H * scale);
      const cv = document.createElement("canvas");
      cv.width = w;
      cv.height = h;
      const ctx = cv.getContext("2d", { willReadFrequently: true })!;
      ctx.scale(scale, scale);
      // Build a list of distinct frames: what changes is how many glyphs show and whether the cursor is on.
      const gfps = 15;
      const total = Math.ceil(p.duration * gfps);
      const state = (tt: number) => `${p.glyphs.filter((g) => g.at <= tt).length}|${o.cursor && (tt >= PRE && tt < PRE + p.typing ? 1 : Math.floor(tt * 2) % 2 === 0 ? 1 : 0)}`;
      const frames: { at: number; ms: number }[] = [];
      let last = "";
      for (let i = 0; i <= total; i++) {
        const tt = Math.min(i / gfps, p.duration);
        const s = state(tt);
        if (s === last) frames[frames.length - 1].ms += 1000 / gfps;
        else frames.push({ at: tt, ms: 1000 / gfps });
        last = s;
      }
      drawFrame(ctx, o, p, p.duration);
      const palette = quantize(ctx.getImageData(0, 0, w, h).data, 256);
      const enc = GIFEncoder();
      for (let i = 0; i < frames.length; i++) {
        if (cancel.current) return;
        drawFrame(ctx, o, p, frames[i].at);
        const idx = applyPalette(ctx.getImageData(0, 0, w, h).data, palette);
        enc.writeFrame(idx, w, h, { palette, delay: Math.round(frames[i].ms), first: i === 0, repeat: 0 });
        if (i % 3 === 2) {
          setJob({ kind: "gif", pct: Math.round(((i + 1) / frames.length) * 100) });
          await new Promise((r) => setTimeout(r, 0));
        }
      }
      enc.finish();
      const blob = new Blob([enc.bytes() as BlobPart], { type: "image/gif" });
      const name = `${base}.gif`;
      download(blob, name);
      setSaved(fmt(t.saved, { name, size: formatBytes(blob.size) }));
    } catch {
      setErr(c.error);
    } finally {
      setJob(null);
    }
  };

  return (
    <div className="space-y-4">
      <Controls>
        <LSeg
          label={t.size}
          value={size}
          onChange={setSize}
          options={[
            { value: "landscape", label: "16:9" },
            { value: "square", label: "1:1" },
            { value: "portrait", label: "9:16" },
          ]}
        />
        <Select label={t.theme} value={theme} onChange={setTheme} containerClassName="w-40" options={CODE_THEME_KEYS.map((k) => ({ value: k, label: t["th_" + k] ?? k }))} />
        <Select label={t.background} value={bg} onChange={setBg} containerClassName="w-36" options={BGS.map((k) => ({ value: k, label: t["bg_" + k] ?? k }))} />
        <Sl label={t.speed} v={cps} set={setCps} min={4} max={60} unit={` ${t.cps}`} className="w-56" />
      </Controls>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-3 lg:sticky lg:top-20">
          <div className="flex min-h-48 items-center justify-center overflow-hidden rounded-2xl border border-border bg-surface-section p-3">
            <canvas ref={view} role="img" aria-label={t.previewAlt} className="block h-auto max-h-[70vh] w-auto max-w-full rounded-lg" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="ghost" size="sm" className="gap-1.5" onClick={() => setPlaying((v) => !v)}>
              {playing ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
              {playing ? t.pause : t.play}
            </Button>
            <Button type="button" variant="ghost" size="sm" className="gap-1.5" onClick={restart}>
              <RotateCcw size={15} aria-hidden="true" />
              {t.replay}
            </Button>
          </div>
          {p && (
            <Stats className="sm:grid-cols-3 lg:grid-cols-3">
              <Stat label={t.length} value={fmt(t.seconds, { n: p.duration.toFixed(1) })} />
              <Stat label={t.lines} value={p.lines} />
              <Stat label={t.resolution} value={`${p.W}×${p.H}`} />
            </Stats>
          )}
          {p?.capped && <p className="text-xs text-amber-700 dark:text-amber-400">{fmt(t.capped, { n: MAX_TYPING })}</p>}
          <div className="flex flex-wrap items-center gap-2">
            {job ? (
              <>
                <Button type="button" variant="primary" isLoading disabled className="gap-1.5">
                  {fmt(job.kind === "video" ? t.recording : t.encoding, { n: job.pct })}
                </Button>
                <Button type="button" variant="secondary" onClick={() => (cancel.current = true)}>
                  {t.cancel}
                </Button>
              </>
            ) : (
              <>
                <Button type="button" variant="primary" className="gap-1.5" disabled={!mime || !code.trim()} onClick={recordVideo}>
                  <Download size={15} aria-hidden="true" />
                  {mime?.startsWith("video/mp4") ? t.downloadMp4 : t.downloadWebm}
                </Button>
                <Button type="button" variant="secondary" className="gap-1.5" disabled={!code.trim()} onClick={makeGif}>
                  <Download size={15} aria-hidden="true" />
                  {t.downloadGif}
                </Button>
              </>
            )}
          </div>
          <p className="text-xs text-text-tertiary" aria-live="polite">
            {saved ?? (mime ? t.recordHint : t.noRecorder)}
          </p>
          <ErrorText msg={err} />
        </div>
        <div className="space-y-4">
          <div className="panel space-y-3">
            <PaneHeader label={t.code} htmlFor="acv-code">
              <Button type="button" size="sm" variant="ghost" disabled={!code} onClick={() => setCode("")}>
                {c.clear}
              </Button>
            </PaneHeader>
            <textarea id="acv-code" className="code-field min-h-56" dir="ltr" wrap="off" spellCheck={false} value={code} onChange={(e) => setCode(e.target.value)} />
            <Select label={t.language} value={lang} onChange={setLang} searchable containerClassName="w-full" options={[{ value: "auto", label: `${t.auto} (${realLang})` }, ...Object.keys(LANGS).map((k) => ({ value: k, label: k }))]} />
            <LSeg
              label={t.frame}
              value={frame}
              onChange={setFrame}
              options={[
                { value: "window", label: t.window },
                { value: "minimal", label: t.minimal },
              ]}
            />
            {frame === "window" && <Input label={t.title} value={title} onChange={(e) => setTitle(e.target.value)} dir="auto" />}
            <MoreOptions c={c}>
              <div className="w-full space-y-3">
                <div className="space-y-3">
                  <Sl label={t.hold} v={hold} set={setHold} min={0} max={10} step={0.5} unit={` ${t.sec}`} />
                  <Check label={t.lineNumbers} v={lineNumbers} set={setLineNumbers} />
                  <Check label={t.cursor} v={cursor} set={setCursor} />
                  <LSeg
                    label={t.gifWidth}
                    value={gifW}
                    onChange={setGifW}
                    options={[
                      { value: "480", label: "480" },
                      { value: "640", label: "640" },
                      { value: "full", label: t.fullSize },
                    ]}
                  />
                  <p className="text-xs text-text-tertiary">{t.gifHint}</p>
                </div>
              </div>
            </MoreOptions>
          </div>
        </div>
      </div>
    </div>
  );
}

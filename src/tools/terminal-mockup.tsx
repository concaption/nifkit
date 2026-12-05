"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Play } from "@/components/icons";
import { Check, Controls, PaneHeader, download, type ToolProps, MoreOptions } from "./kit";
import { CanvasView, LSeg, PngActions, Sl, canvasBlob, Swatches, gradCss } from "./_creator/ui";
import { GRADS, MONO, canvas, gradient, rr, slugify } from "./_creator/draw";

type Pal = { bg: string; fg: string; prompt: string; path: string; dim: string; ok: string; err: string; warn: string; bar: string; title: string };
const THEMES: Record<string, Pal> = {
  midnight: { bg: "#1e1e2e", fg: "#cdd6f4", prompt: "#a6e3a1", path: "#89b4fa", dim: "#7f849c", ok: "#a6e3a1", err: "#f38ba8", warn: "#f9e2af", bar: "#181825", title: "#a6adc8" },
  classic: { bg: "#0c0c0c", fg: "#d4d4d4", prompt: "#16c60c", path: "#3b78ff", dim: "#767676", ok: "#16c60c", err: "#e74856", warn: "#f9f1a5", bar: "#1f1f1f", title: "#bbbbbb" },
  dracula: { bg: "#282a36", fg: "#f8f8f2", prompt: "#50fa7b", path: "#bd93f9", dim: "#6272a4", ok: "#50fa7b", err: "#ff5555", warn: "#f1fa8c", bar: "#21222c", title: "#bfbfbf" },
  nord: { bg: "#2e3440", fg: "#d8dee9", prompt: "#a3be8c", path: "#88c0d0", dim: "#616e88", ok: "#a3be8c", err: "#bf616a", warn: "#ebcb8b", bar: "#272c36", title: "#d8dee9" },
  light: { bg: "#ffffff", fg: "#24292f", prompt: "#116329", path: "#0550ae", dim: "#6e7781", ok: "#1a7f37", err: "#cf222e", warn: "#9a6700", bar: "#f3f4f6", title: "#57606a" },
  solarized: { bg: "#fdf6e3", fg: "#586e75", prompt: "#859900", path: "#268bd2", dim: "#93a1a1", ok: "#859900", err: "#dc322f", warn: "#b58900", bar: "#eee8d5", title: "#657b83" },
  retro: { bg: "#0a0f0a", fg: "#33ff66", prompt: "#33ff66", path: "#9dffb5", dim: "#1f9c40", ok: "#9dffb5", err: "#ff6b6b", warn: "#e8ff6b", bar: "#111a11", title: "#33ff66" },
};
type Frame = "mac" | "windows" | "minimal";
type PromptStyle = "dollar" | "arrow" | "percent" | "ps" | "full" | "custom";

type Seg = { t: string; c: keyof Pal };
type Line = { kind: "cmd" | "out" | "blank"; prompt: Seg[]; body: Seg[] };
type Opts = { text: string; theme: Pal; frame: Frame; title: string; prompt: PromptStyle; user: string; host: string; path: string; custom: string; fs: number; pad: number; bg: string; cols: number; shadow: boolean };

function promptSegs(o: Opts): Seg[] {
  switch (o.prompt) {
    case "dollar":
      return [{ t: "$ ", c: "prompt" }];
    case "arrow":
      return [{ t: "❯ ", c: "prompt" }];
    case "percent":
      return [{ t: "% ", c: "prompt" }];
    case "ps":
      return [{ t: `PS ${o.path || "C:\\"}> `, c: "path" }];
    case "full":
      return [
        { t: `${o.user}@${o.host}`, c: "prompt" },
        { t: ":", c: "fg" },
        { t: o.path, c: "path" },
        { t: "$ ", c: "fg" },
      ];
    default:
      return [{ t: o.custom ? o.custom + " " : "", c: "prompt" }];
  }
}

function outColor(s: string): keyof Pal {
  const x = s.trim().toLowerCase();
  if (/^(✓|✔|ok\b|done\b|success|added|\+ )/.test(x)) return "ok";
  if (/^(✗|✘|×|error|err!|fatal|failed|fail\b|- )/.test(x)) return "err";
  if (/^(warn|warning|⚠|!)/.test(x)) return "warn";
  if (/^(#|\/\/)/.test(x)) return "dim";
  return "fg";
}

/** Break the session text into styled lines, hard-wrapping at `cols` characters. */
function parse(o: Opts): Line[] {
  const out: Line[] = [];
  const pr = promptSegs(o);
  const prLen = Array.from(pr.map((s) => s.t).join("")).length;
  for (const raw of o.text.replace(/\t/g, "  ").replace(/\s+$/, "").split("\n")) {
    if (/^\$ ?/.test(raw) && raw.startsWith("$")) {
      const cmd = raw.replace(/^\$ ?/, "");
      const chars = Array.from(cmd);
      const first = Math.max(1, o.cols - prLen);
      out.push({ kind: "cmd", prompt: pr, body: [{ t: chars.slice(0, first).join(""), c: "fg" }] });
      for (let i = first; i < chars.length; i += o.cols) out.push({ kind: "cmd", prompt: [], body: [{ t: chars.slice(i, i + o.cols).join(""), c: "fg" }] });
    } else if (!raw.trim()) out.push({ kind: "blank", prompt: [], body: [] });
    else {
      const c = outColor(raw);
      const chars = Array.from(raw);
      for (let i = 0; i < chars.length; i += o.cols) out.push({ kind: "out", prompt: [], body: [{ t: chars.slice(i, i + o.cols).join(""), c }] });
    }
  }
  return out;
}

function geometry(o: Opts, lines: Line[]) {
  const meas = canvas(1, 1).ctx;
  meas.font = `${o.fs}px ${MONO}`;
  const cw = meas.measureText("M").width;
  const lh = Math.round(o.fs * 1.55);
  const ip = Math.round(o.fs * 1.3);
  const bar = o.frame === "minimal" ? (o.title ? Math.round(o.fs * 2.2) : 0) : Math.round(o.fs * 2.5);
  const longest = Math.max(20, ...lines.map((l) => Array.from([...l.prompt, ...l.body].map((s) => s.t).join("")).length));
  const W = Math.ceil(Math.max(o.fs * 26, longest * cw + ip * 2));
  const H = Math.ceil(bar + ip * 2 + Math.max(1, lines.length) * lh);
  const m = GRADS[o.bg] ? o.pad : 0;
  return { cw, lh, ip, bar, W, H, m, TW: W + m * 2, TH: H + m * 2 };
}

function drawFrame(ctx: CanvasRenderingContext2D, o: Opts, g: ReturnType<typeof geometry>) {
  const { W, bar, m } = g;
  const th = o.theme;
  if (!bar) return;
  ctx.fillStyle = th.bar;
  ctx.save();
  rr(ctx, m, m, W, g.H, 10);
  ctx.clip();
  ctx.fillRect(m, m, W, bar);
  ctx.restore();
  const cy = m + bar / 2;
  if (o.frame === "mac")
    ["#ff5f57", "#febc2e", "#28c840"].forEach((col, i) => {
      ctx.beginPath();
      ctx.arc(m + g.ip + i * o.fs * 1.25, cy, o.fs * 0.42, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
    });
  if (o.frame === "windows") {
    ctx.strokeStyle = th.title;
    ctx.lineWidth = 1.2;
    const s = o.fs * 0.42;
    const x3 = m + W - g.ip, x2 = x3 - o.fs * 2.4, x1 = x2 - o.fs * 2.4;
    ctx.beginPath();
    ctx.moveTo(x1 - s, cy);
    ctx.lineTo(x1 + s, cy);
    ctx.stroke();
    ctx.strokeRect(x2 - s, cy - s, s * 2, s * 2);
    ctx.beginPath();
    ctx.moveTo(x3 - s, cy - s);
    ctx.lineTo(x3 + s, cy + s);
    ctx.moveTo(x3 + s, cy - s);
    ctx.lineTo(x3 - s, cy + s);
    ctx.stroke();
  }
  if (o.title) {
    ctx.font = `${Math.round(o.fs * 0.85)}px ${MONO}`;
    ctx.fillStyle = th.title;
    ctx.textBaseline = "middle";
    if (o.frame === "windows") {
      ctx.textAlign = "left";
      ctx.fillText(o.title, m + g.ip, cy);
    } else {
      ctx.textAlign = "center";
      ctx.fillText(o.title, m + W / 2, cy);
    }
    ctx.textAlign = "left";
  }
}

function renderPng(o: Opts, scale: number) {
  const lines = parse(o);
  const g = geometry(o, lines);
  const { cv, ctx } = canvas(g.TW, g.TH, scale);
  const grad = GRADS[o.bg];
  if (grad) {
    ctx.fillStyle = gradient(ctx, g.TW, g.TH, grad[0], grad[1]);
    ctx.fillRect(0, 0, g.TW, g.TH);
  }
  ctx.save();
  if (o.shadow && g.m) {
    ctx.shadowColor = "rgba(0,0,0,0.4)";
    ctx.shadowBlur = Math.min(g.m, 50);
    ctx.shadowOffsetY = Math.min(g.m / 2, 20);
  }
  rr(ctx, g.m, g.m, g.W, g.H, 10);
  ctx.fillStyle = o.theme.bg;
  ctx.fill();
  ctx.restore();
  drawFrame(ctx, o, g);
  ctx.font = `${o.fs}px ${MONO}`;
  ctx.textBaseline = "middle";
  lines.forEach((l, i) => {
    let x = g.m + g.ip;
    const y = g.m + g.bar + g.ip + i * g.lh + g.lh / 2;
    for (const s of [...l.prompt, ...l.body]) {
      ctx.fillStyle = o.theme[s.c];
      ctx.fillText(s.t, x, y);
      x += Array.from(s.t).length * g.cw;
    }
  });
  return cv;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Animated SVG: commands type out character by character, output lines appear after each command. */
function renderSvg(o: Opts, speed: number, loop: boolean) {
  const lines = parse(o);
  const g = geometry(o, lines);
  const th = o.theme;
  const B = (s: number) => (loop ? `clk.begin+${s.toFixed(2)}s` : `${s.toFixed(2)}s`);
  const parts: string[] = [];
  const grad = GRADS[o.bg];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${g.TW}" height="${g.TH}" viewBox="0 0 ${g.TW} ${g.TH}" font-family='${MONO.replace(/'/g, "")}' font-size="${o.fs}">`);
  parts.push(`<defs>${grad ? `<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${grad[0]}"/><stop offset="1" stop-color="${grad[1]}"/></linearGradient>` : ""}${o.shadow && g.m ? `<filter id="sh" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="${Math.min(g.m / 2, 20)}" stdDeviation="${Math.min(g.m, 50) / 2}" flood-opacity="0.4"/></filter>` : ""}<clipPath id="win"><rect x="${g.m}" y="${g.m}" width="${g.W}" height="${g.H}" rx="10"/></clipPath></defs>`);
  if (grad) parts.push(`<rect width="100%" height="100%" fill="url(#bg)"/>`);
  parts.push(`<rect x="${g.m}" y="${g.m}" width="${g.W}" height="${g.H}" rx="10" fill="${th.bg}"${o.shadow && g.m ? ' filter="url(#sh)"' : ""}/>`);
  if (g.bar) {
    const cy = g.m + g.bar / 2;
    parts.push(`<rect x="${g.m}" y="${g.m}" width="${g.W}" height="${g.bar}" fill="${th.bar}" clip-path="url(#win)"/>`);
    if (o.frame === "mac") ["#ff5f57", "#febc2e", "#28c840"].forEach((col, i) => parts.push(`<circle cx="${g.m + g.ip + i * o.fs * 1.25}" cy="${cy}" r="${o.fs * 0.42}" fill="${col}"/>`));
    if (o.frame === "windows") {
      const s = o.fs * 0.42, x3 = g.m + g.W - g.ip, x2 = x3 - o.fs * 2.4, x1 = x2 - o.fs * 2.4;
      parts.push(`<g stroke="${th.title}" stroke-width="1.2" fill="none"><path d="M${x1 - s} ${cy}H${x1 + s}"/><rect x="${x2 - s}" y="${cy - s}" width="${s * 2}" height="${s * 2}"/><path d="M${x3 - s} ${cy - s}L${x3 + s} ${cy + s}M${x3 + s} ${cy - s}L${x3 - s} ${cy + s}"/></g>`);
    }
    if (o.title) parts.push(`<text x="${o.frame === "windows" ? g.m + g.ip : g.m + g.W / 2}" y="${cy}" dominant-baseline="central" text-anchor="${o.frame === "windows" ? "start" : "middle"}" font-size="${Math.round(o.fs * 0.85)}" fill="${th.title}">${esc(o.title)}</text>`);
  }
  if (loop) parts.push(`<rect width="0" height="0"><animate id="clk" attributeName="x" values="0;0" dur="${0}s" begin="0s;clk.end"/></rect>`);
  let t = 0.4;
  let lastY = g.m + g.bar + g.ip + g.lh / 2;
  lines.forEach((l, i) => {
    const y = g.m + g.bar + g.ip + i * g.lh + g.lh / 2;
    const prLen = Array.from(l.prompt.map((s) => s.t).join("")).length;
    const bodyLen = Array.from(l.body.map((s) => s.t).join("")).length;
    const x0 = g.m + g.ip;
    const spans = [...l.prompt, ...l.body].map((s) => `<tspan fill="${th[s.c]}">${esc(s.t)}</tspan>`).join("");
    const reset = loop ? `<set attributeName="opacity" to="0" begin="clk.begin"/>` : "";
    if (l.kind === "cmd") {
      const dur = Math.max(0.05, bodyLen * speed);
      const id = `c${i}`;
      const w0 = prLen * g.cw, w1 = (prLen + bodyLen) * g.cw + 2;
      const steps = Array.from({ length: bodyLen + 1 }, (_, k) => (w0 + k * g.cw).toFixed(1));
      steps[steps.length - 1] = w1.toFixed(1);
      parts.push(`<clipPath id="${id}"><rect x="${x0}" y="${y - g.lh / 2}" width="${w0}" height="${g.lh}"><animate attributeName="width" values="${steps.join(";")}" calcMode="discrete" begin="${B(t + (prLen && l.prompt.length ? 0.35 : 0))}" dur="${dur}s" fill="freeze"/>${loop ? `<set attributeName="width" to="${w0}" begin="clk.begin"/>` : ""}</rect></clipPath>`);
      parts.push(`<g opacity="0"><set attributeName="opacity" to="1" begin="${B(t)}" fill="freeze"/>${reset}<text x="${x0}" y="${y}" dominant-baseline="central" xml:space="preserve" clip-path="url(#${id})">${spans}</text></g>`);
      t += (l.prompt.length ? 0.35 : 0) + dur + 0.3;
    } else {
      parts.push(`<g opacity="0"><set attributeName="opacity" to="1" begin="${B(t)}" fill="freeze"/>${reset}<text x="${x0}" y="${y}" dominant-baseline="central" xml:space="preserve">${spans}</text></g>`);
      t += l.kind === "blank" ? 0.08 : 0.07;
    }
    lastY = y;
  });
  // A final prompt with a blinking cursor.
  const pr = promptSegs(o);
  const fy = lastY + g.lh;
  if (fy + g.lh / 2 <= g.m + g.H) {
    const prLen = Array.from(pr.map((s) => s.t).join("")).length;
    parts.push(`<g opacity="0"><set attributeName="opacity" to="1" begin="${B(t)}" fill="freeze"/>${loop ? `<set attributeName="opacity" to="0" begin="clk.begin"/>` : ""}<text x="${g.m + g.ip}" y="${fy}" dominant-baseline="central" xml:space="preserve">${pr.map((s) => `<tspan fill="${th[s.c]}">${esc(s.t)}</tspan>`).join("")}</text><rect x="${g.m + g.ip + prLen * g.cw}" y="${fy - o.fs * 0.6}" width="${g.cw}" height="${o.fs * 1.2}" fill="${th.fg}"><animate attributeName="opacity" values="1;0;1" dur="1s" repeatCount="indefinite"/></rect></g>`);
  }
  const total = t + 2.5;
  let svg = parts.join("\n") + "\n</svg>\n";
  if (loop) svg = svg.replace(`dur="0s" begin="0s;clk.end"`, `dur="${total.toFixed(2)}s" begin="0s;clk.end"`);
  return { svg, total };
}

export default function TerminalMockup({ t, c }: ToolProps) {
  const [text, setText] = useState(t.sample);
  const [theme, setTheme] = useState("midnight");
  const [frame, setFrame] = useState<Frame>("mac");
  const [title, setTitle] = useState("zsh");
  const [prompt, setPrompt] = useState<PromptStyle>("arrow");
  const [user, setUser] = useState("maya");
  const [host, setHost] = useState("devbox");
  const [path, setPath] = useState("~/app");
  const [custom, setCustom] = useState("λ");
  const [fs, setFs] = useState(15);
  const [pad, setPad] = useState(56);
  const [bg, setBg] = useState("ocean");
  const [cols, setCols] = useState(80);
  const [shadow, setShadow] = useState(true);
  const [speed, setSpeed] = useState(55);
  const [loop, setLoop] = useState(true);
  const o = useMemo<Opts>(() => ({ text, theme: THEMES[theme], frame, title, prompt, user, host, path, custom, fs, pad, bg, cols, shadow }), [text, theme, frame, title, prompt, user, host, path, custom, fs, pad, bg, cols, shadow]);
  const base = slugify(title, "terminal");

  return (
    <div className="space-y-4">
      <Controls>
        <LSeg
          label={t.frame}
          value={frame}
          onChange={setFrame}
          options={[
            { value: "mac", label: "macOS" },
            { value: "windows", label: "Windows" },
            { value: "minimal", label: t.minimal },
          ]}
        />
        <Swatches label={t.theme} value={theme} onChange={setTheme} options={Object.keys(THEMES).map((k) => ({ value: k, label: t["th_" + k] ?? k, css: `linear-gradient(135deg, ${THEMES[k].bg} 55%, ${THEMES[k].prompt} 55%)` }))} />
        <Select
          label={t.prompt}
          value={prompt}
          onChange={(v) => setPrompt(v as PromptStyle)}
          containerClassName="w-44"
          options={[
            { value: "dollar", label: "$" },
            { value: "arrow", label: "❯" },
            { value: "percent", label: "%" },
            { value: "ps", label: "PS C:\\>" },
            { value: "full", label: "user@host:~$" },
            { value: "custom", label: t.customPrompt },
          ]}
        />
        <Swatches label={t.background} value={bg} onChange={setBg} options={Object.keys(GRADS).map((k) => ({ value: k, label: t["bg_" + k] ?? k, css: gradCss(GRADS[k]) }))} />
      </Controls>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-3 lg:sticky lg:top-20">
          <CanvasView label={t.previewAlt} deps={[o]} draw={() => renderPng(o, Math.min(2, window.devicePixelRatio || 1))} checker={bg === "none"} />
          <PngActions make={() => canvasBlob(renderPng(o, 2))} filename={`${base}.png`} t={t} c={c}>
            <Button type="button" variant="secondary" className="gap-1.5" onClick={() => download(renderSvg(o, speed / 1000, loop).svg, `${base}-animated.svg`, "image/svg+xml")}>
              <Play size={15} aria-hidden="true" />
              {t.downloadSvg}
            </Button>
          </PngActions>
        </div>
        <div className="space-y-4">
          <div className="panel space-y-3">
            <PaneHeader label={t.session} htmlFor="tm-text">
              <Button type="button" size="sm" variant="ghost" disabled={!text} onClick={() => setText("")}>
                {c.clear}
              </Button>
            </PaneHeader>
            <textarea id="tm-text" className="code-field min-h-56" dir="ltr" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} aria-describedby="tm-hint" />
            <p id="tm-hint" className="text-xs text-text-tertiary">
              {t.sessionHint}
            </p>
            <Input label={t.title} value={title} onChange={(e) => setTitle(e.target.value)} dir="auto" />
            {prompt === "full" && (
              <div className="grid grid-cols-3 gap-2">
                <Input label={t.user} value={user} onChange={(e) => setUser(e.target.value)} dir="ltr" />
                <Input label={t.host} value={host} onChange={(e) => setHost(e.target.value)} dir="ltr" />
                <Input label={t.path} value={path} onChange={(e) => setPath(e.target.value)} dir="ltr" />
              </div>
            )}
            {prompt === "ps" && <Input label={t.path} value={path} onChange={(e) => setPath(e.target.value)} dir="ltr" />}
            {prompt === "custom" && <Input label={t.customPrompt} value={custom} onChange={(e) => setCustom(e.target.value)} dir="ltr" />}
          </div>
          <div className="panel space-y-4">
            <Sl label={t.speed} v={speed} set={setSpeed} min={15} max={200} step={5} unit=" ms" />
            <Check label={t.loop} v={loop} set={setLoop} />
            <MoreOptions c={c}>
              <div className="w-full space-y-3">
                <div className="space-y-4">
                  <Sl label={t.fontSize} v={fs} set={setFs} min={10} max={28} unit="px" />
                  <Sl label={t.padding} v={pad} set={setPad} min={0} max={128} step={4} unit="px" />
                  <Sl label={t.wrapAt} v={cols} set={setCols} min={30} max={160} step={1} />
                  <Check label={t.shadow} v={shadow} set={setShadow} />
                </div>
              </div>
            </MoreOptions>
          </div>
        </div>
      </div>
    </div>
  );
}

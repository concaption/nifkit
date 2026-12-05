"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Copy, Download } from "@/components/icons";
import { Check, Controls, ErrorText, PaneHeader, Segmented, download, type ToolProps } from "./kit";
import { canvasBlob } from "./_design/ui";
import { guessLang, highlight, LANGS, type TokType } from "./_design/a-highlight";
import { Sl } from "./_design/a-ui";

type Theme = { bg: string; fg: string; title: string; ln: string } & Record<TokType, string>;
const TH = (
  bg: string,
  fg: string,
  comment: string,
  keyword: string,
  string: string,
  number: string,
  func: string,
  type: string,
  punct: string,
  tag: string,
  attr: string,
  prop: string,
  cnst: string,
  ln: string,
  title: string,
): Theme => ({ bg, fg, plain: fg, comment, keyword, string, number, func, type, punct, tag, attr, prop, const: cnst, ln, title });
const THEMES: Record<string, Theme> = {
  midnight: TH("#1e1e2e", "#cdd6f4", "#6c7086", "#cba6f7", "#a6e3a1", "#fab387", "#89b4fa", "#f9e2af", "#9399b2", "#89b4fa", "#f9e2af", "#89dceb", "#fab387", "#585b70", "#a6adc8"),
  onedark: TH("#282c34", "#abb2bf", "#7f848e", "#c678dd", "#98c379", "#d19a66", "#61afef", "#e5c07b", "#abb2bf", "#e06c75", "#d19a66", "#e06c75", "#d19a66", "#4b5263", "#9da5b4"),
  dracula: TH("#282a36", "#f8f8f2", "#6272a4", "#ff79c6", "#f1fa8c", "#bd93f9", "#50fa7b", "#8be9fd", "#f8f8f2", "#ff79c6", "#50fa7b", "#66d9ef", "#bd93f9", "#6272a4", "#bfbfbf"),
  nord: TH("#2e3440", "#d8dee9", "#616e88", "#81a1c1", "#a3be8c", "#b48ead", "#88c0d0", "#8fbcbb", "#eceff4", "#81a1c1", "#8fbcbb", "#88c0d0", "#b48ead", "#4c566a", "#d8dee9"),
  monokai: TH("#272822", "#f8f8f2", "#75715e", "#f92672", "#e6db74", "#ae81ff", "#a6e22e", "#66d9ef", "#f8f8f2", "#f92672", "#a6e22e", "#66d9ef", "#ae81ff", "#75715e", "#cfcfc2"),
  github: TH("#ffffff", "#24292f", "#6e7781", "#cf222e", "#0a3069", "#0550ae", "#8250df", "#953800", "#24292f", "#116329", "#0550ae", "#0550ae", "#0550ae", "#8c959f", "#57606a"),
  solarized: TH("#fdf6e3", "#586e75", "#93a1a1", "#859900", "#2aa198", "#d33682", "#268bd2", "#b58900", "#657b83", "#268bd2", "#b58900", "#cb4b16", "#d33682", "#93a1a1", "#657b83"),
};
const BGS: Record<string, [string, string] | null> = {
  violet: ["#a78bfa", "#ec4899"],
  ocean: ["#22d3ee", "#3b82f6"],
  sunset: ["#fb923c", "#e11d48"],
  mint: ["#6ee7b7", "#14b8a6"],
  slate: ["#475569", "#0f172a"],
  paper: ["#f5f5f4", "#e7e5e4"],
  none: null,
};
const FONT = `ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace`;
const SAMPLE = `// Debounce a function call
export function debounce<T extends (...a: unknown[]) => void>(fn: T, ms = 200) {
  let id: ReturnType<typeof setTimeout> | undefined;
  return (...args: Parameters<T>) => {
    clearTimeout(id);
    id = setTimeout(() => fn(...args), ms);
  };
}`;

type Opts = {
  code: string;
  lang: string;
  theme: Theme;
  bg: [string, string] | null;
  pad: number;
  fs: number;
  lines: boolean;
  chrome: boolean;
  title: string;
  radius: number;
  shadow: boolean;
  minW: number;
  startLine: number;
};

function render(o: Opts, scale: number) {
  const tokens = highlight(o.code.replace(/\t/g, "  ").replace(/\s+$/, ""), o.lang);
  const meas = document.createElement("canvas").getContext("2d")!;
  meas.font = `${o.fs}px ${FONT}`;
  const lh = Math.round(o.fs * 1.6);
  const ip = Math.round(o.fs * 1.5);
  const gutter = o.lines ? meas.measureText(String(o.startLine + tokens.length - 1)).width + o.fs * 1.4 : 0;
  const contentW = Math.max(0, ...tokens.map((l) => meas.measureText(l.map((x) => x.v).join("")).width));
  const head = o.chrome || o.title ? Math.round(o.fs * 2.6) : 0;
  const W = Math.ceil(Math.max(o.minW, gutter + contentW + ip * 2));
  const H = Math.ceil(head + tokens.length * lh + ip * 2 - (head ? ip * 0.4 : 0));
  const cv = document.createElement("canvas");
  cv.width = Math.round((W + o.pad * 2) * scale);
  cv.height = Math.round((H + o.pad * 2) * scale);
  const ctx = cv.getContext("2d")!;
  ctx.scale(scale, scale);
  if (o.bg) {
    const g = ctx.createLinearGradient(0, 0, W + o.pad * 2, H + o.pad * 2);
    g.addColorStop(0, o.bg[0]);
    g.addColorStop(1, o.bg[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W + o.pad * 2, H + o.pad * 2);
  }
  const x0 = o.pad,
    y0 = o.pad;
  ctx.save();
  if (o.shadow && o.pad > 0) {
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = Math.min(o.pad, 48);
    ctx.shadowOffsetY = Math.min(o.pad / 2, 20);
  }
  ctx.beginPath();
  ctx.roundRect(x0, y0, W, H, o.radius);
  ctx.fillStyle = o.theme.bg;
  ctx.fill();
  ctx.restore();
  if (head) {
    const cy = y0 + head / 2 + ip * 0.2;
    if (o.chrome)
      ["#ff5f57", "#febc2e", "#28c840"].forEach((col, i) => {
        ctx.beginPath();
        ctx.arc(x0 + ip + i * o.fs * 1.25, cy, o.fs * 0.42, 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.fill();
      });
    if (o.title) {
      ctx.font = `${Math.round(o.fs * 0.9)}px ${FONT}`;
      ctx.fillStyle = o.theme.title;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(o.title, x0 + W / 2, cy);
      ctx.textAlign = "left";
    }
  }
  ctx.font = `${o.fs}px ${FONT}`;
  ctx.textBaseline = "middle";
  const top = y0 + head + ip - (head ? ip * 0.4 : 0);
  tokens.forEach((line, n) => {
    const y = top + n * lh + lh / 2;
    if (o.lines) {
      ctx.fillStyle = o.theme.ln;
      ctx.textAlign = "right";
      ctx.fillText(String(o.startLine + n), x0 + ip + gutter - o.fs * 1.4, y);
      ctx.textAlign = "left";
    }
    let x = x0 + ip + gutter;
    for (const tk of line) {
      ctx.fillStyle = o.theme[tk.t] ?? o.theme.fg;
      ctx.fillText(tk.v, x, y);
      x += ctx.measureText(tk.v).width;
    }
  });
  return cv;
}

export default function CodeToImage({ t, c }: ToolProps) {
  const [code, setCode] = useState(SAMPLE);
  const [lang, setLang] = useState("auto");
  const [theme, setTheme] = useState("midnight");
  const [bg, setBg] = useState("violet");
  const [pad, setPad] = useState(56);
  const [fs, setFs] = useState(15);
  const [lines, setLines] = useState(true);
  const [chrome, setChrome] = useState(true);
  const [title, setTitle] = useState("debounce.ts");
  const [radius, setRadius] = useState(12);
  const [shadow, setShadow] = useState(true);
  const [minW, setMinW] = useState(480);
  const [startLine, setStartLine] = useState(1);
  const [scale, setScale] = useState<"1" | "2" | "3">("2");
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const holder = useRef<HTMLDivElement>(null);
  const realLang = lang === "auto" ? guessLang(code) : lang;
  const opts = useMemo<Opts>(
    () => ({ code, lang: realLang, theme: THEMES[theme], bg: BGS[bg], pad, fs, lines, chrome, title, radius, shadow, minW, startLine }),
    [code, realLang, theme, bg, pad, fs, lines, chrome, title, radius, shadow, minW, startLine],
  );
  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cv = render(opts, dpr);
    cv.style.width = `${cv.width / dpr}px`;
    cv.style.maxWidth = "100%";
    cv.style.height = "auto";
    cv.setAttribute("role", "img");
    cv.setAttribute("aria-label", t.previewAlt);
    el.replaceChildren(cv);
  }, [opts, t.previewAlt]);
  const fileName = (title.replace(/[^\w.-]+/g, "-").replace(/\.[^.]*$/, "") || "code") + ".png";
  const exportPng = async () => canvasBlob(render(opts, +scale));
  return (
    <div className="space-y-4">
      <Controls>
        <Select
          label={t.language}
          value={lang}
          onChange={setLang}
          searchable
          containerClassName="w-44"
          options={[{ value: "auto", label: `${t.auto} (${realLang})` }, ...Object.keys(LANGS).map((k) => ({ value: k, label: k }))]}
        />
        <Select label={t.theme} value={theme} onChange={setTheme} containerClassName="w-40" options={Object.keys(THEMES).map((k) => ({ value: k, label: t[k] ?? k }))} />
        <Select label={t.background} value={bg} onChange={setBg} containerClassName="w-40" options={Object.keys(BGS).map((k) => ({ value: k, label: t[k] ?? k }))} />
        <Check label={t.lineNumbers} v={lines} set={setLines} />
        <Check label={t.window} v={chrome} set={setChrome} />
        <Check label={t.shadow} v={shadow} set={setShadow} />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-4">
          <div ref={holder} className="flex min-h-48 items-center justify-center overflow-auto rounded-2xl border border-border bg-surface-section p-3" />
          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              label={t.scale}
              value={scale}
              onChange={setScale}
              options={[
                { value: "1", label: "1x" },
                { value: "2", label: "2x" },
                { value: "3", label: "3x" },
              ]}
            />
            <div className="flex flex-wrap gap-2 sm:ms-auto">
              <Button type="button" variant="primary" className="gap-1.5" onClick={async () => download(await exportPng(), fileName)}>
                <Download size={15} aria-hidden="true" />
                {t.downloadPng}
              </Button>
              <Button
                type="button"
                variant="secondary"
                className="gap-1.5"
                onClick={async () => {
                  setErr(null);
                  try {
                    if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) throw new Error("x");
                    await navigator.clipboard.write([new ClipboardItem({ "image/png": exportPng() })]);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  } catch {
                    setErr(t.copyUnsupported);
                  }
                }}
              >
                <Copy size={15} aria-hidden="true" />
                {copied ? c.copied : t.copyImage}
              </Button>
            </div>
          </div>
          <ErrorText msg={err} />
          <div className="min-w-0">
            <PaneHeader label={t.code} htmlFor="cti-code">
              <Button type="button" size="sm" variant="ghost" disabled={!code} onClick={() => setCode("")}>
                {c.clear}
              </Button>
            </PaneHeader>
            <textarea id="cti-code" className="code-field min-h-56" dir="ltr" spellCheck={false} value={code} onChange={(e) => setCode(e.target.value)} placeholder={t.placeholder} />
          </div>
        </div>
        <div className="panel space-y-4 self-start">
          <div>
            <label className="label" htmlFor="cti-title">
              {t.title}
            </label>
            <input id="cti-title" className="field" dir="auto" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <Sl label={t.padding} v={pad} set={setPad} min={0} max={128} step={4} unit="px" />
          <Sl label={t.fontSize} v={fs} set={setFs} min={10} max={28} unit="px" />
          <Sl label={t.radius} v={radius} set={setRadius} min={0} max={24} unit="px" />
          <Sl label={t.minWidth} v={minW} set={setMinW} min={200} max={1400} step={20} unit="px" />
          {lines && <Sl label={t.startLine} v={startLine} set={setStartLine} min={1} max={999} />}
        </div>
      </div>
    </div>
  );
}

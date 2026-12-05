"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Download } from "@/components/icons";
import { Check, Controls, ErrorText, FileDrop, Output, Segmented, baseName, download, formatBytes, type ToolProps } from "./kit";
import { ctx2d, encode, loadImg, newCanvas, rgbToHex, toCanvas } from "./_image-2/canvas";
import { Grow, IMG_ACCEPT } from "./_image-2/ui";
import { sampleFile } from "./_image-2/sample";

const SETS: Record<string, string> = {
  standard: " .:-=+*#%@",
  detailed: " .'`^\",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$",
  blocks: " ░▒▓█",
  dots: " ⠁⠃⠇⠏⠟⠿⡿⣿",
  binary: " 01",
};

type Cell = { ch: string; r: number; g: number; b: number };

function toAscii(src: HTMLCanvasElement, o: { cols: number; chars: string; invert: boolean; contrast: number; brightness: number }) {
  const cols = o.cols;
  const rows = Math.max(1, Math.round((cols * src.height) / src.width / 2));
  const small = newCanvas(cols, rows);
  const x = ctx2d(small);
  x.imageSmoothingQuality = "high";
  x.drawImage(src, 0, 0, cols, rows);
  const d = x.getImageData(0, 0, cols, rows).data;
  const chars = [...(o.chars || " #")];
  const n = chars.length - 1;
  const k = (259 * (o.contrast + 255)) / (255 * (259 - o.contrast));
  const grid: Cell[][] = [];
  for (let y = 0; y < rows; y++) {
    const row: Cell[] = [];
    for (let xx = 0; xx < cols; xx++) {
      const i = (y * cols + xx) * 4;
      const a = d[i + 3] / 255;
      const r = d[i] * a + 255 * (1 - a),
        g = d[i + 1] * a + 255 * (1 - a),
        b = d[i + 2] * a + 255 * (1 - a);
      let l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      l = Math.min(255, Math.max(0, k * (l - 128) + 128 + o.brightness));
      // Dark pixels get dense glyphs (for dark text on a light page) unless inverted.
      const v = o.invert ? l / 255 : 1 - l / 255;
      row.push({ ch: chars[Math.round(v * n)], r: d[i], g: d[i + 1], b: d[i + 2] });
    }
    grid.push(row);
  }
  return grid;
}

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function toHtml(grid: Cell[][], color: boolean, dark: boolean) {
  const body = grid
    .map((row) => {
      if (!color) return esc(row.map((c) => c.ch).join(""));
      let out = "",
        cur = "",
        run = "";
      for (const c of row) {
        const hex = rgbToHex(c.r, c.g, c.b);
        if (hex !== cur && run) {
          out += `<span style="color:${cur}">${esc(run)}</span>`;
          run = "";
        }
        cur = hex;
        run += c.ch;
      }
      if (run) out += `<span style="color:${cur}">${esc(run)}</span>`;
      return out;
    })
    .join("\n");
  return `<!doctype html><meta charset="utf-8"><title>ASCII art</title><body style="margin:0;background:${dark ? "#000" : "#fff"};color:${dark ? "#eee" : "#111"}"><pre style="font:10px/1 ui-monospace,Menlo,Consolas,monospace;margin:16px">${body}</pre></body>`;
}

function paint(grid: Cell[][], color: boolean, dark: boolean, cell = 10) {
  const rows = grid.length,
    cols = grid[0]?.length ?? 1;
  const cw = cell * 0.6;
  const cv = newCanvas(cols * cw + 2 * cell, rows * cell + 2 * cell);
  const x = ctx2d(cv);
  x.fillStyle = dark ? "#000" : "#fff";
  x.fillRect(0, 0, cv.width, cv.height);
  x.font = `${cell}px ui-monospace, Menlo, Consolas, monospace`;
  x.textBaseline = "top";
  grid.forEach((row, y) =>
    row.forEach((c, i) => {
      if (c.ch === " ") return;
      x.fillStyle = color ? `rgb(${c.r},${c.g},${c.b})` : dark ? "#eee" : "#111";
      x.fillText(c.ch, cell + i * cw, cell + y * cell);
    }),
  );
  return cv;
}

export default function ImageToAscii({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [src, setSrc] = useState<HTMLCanvasElement | null>(null);
  const [cols, setCols] = useState(100);
  const [set, setSet] = useState("standard");
  const [custom, setCustom] = useState(" .oO@");
  const [invert, setInvert] = useState(false);
  const [contrast, setContrast] = useState(0);
  const [brightness, setBrightness] = useState(0);
  const [color, setColor] = useState(false);
  const [dark, setDark] = useState<"light" | "dark">("light");
  const [err, setErr] = useState<string | null>(null);
  const view = useRef<HTMLCanvasElement>(null);
  const chars = set === "custom" ? custom : SETS[set];
  const isDark = dark === "dark";

  const grid = useMemo(() => (src ? toAscii(src, { cols, chars, invert: invert !== isDark, contrast, brightness }) : null), [src, cols, chars, invert, isDark, contrast, brightness]);
  const text = useMemo(() => (grid ? grid.map((r) => r.map((c) => c.ch).join("").trimEnd()).join("\n") : ""), [grid]);

  useEffect(() => {
    if (!grid || !view.current) return;
    const cv = paint(grid, color, isDark, 8);
    const v = view.current;
    v.width = cv.width;
    v.height = cv.height;
    ctx2d(v).drawImage(cv, 0, 0);
  }, [grid, color, isDark]);

  async function open(f?: File) {
    if (!f) return;
    try {
      setSrc(toCanvas(await loadImg(f), 1600));
      setFile(f);
      setErr(null);
    } catch {
      setErr(c.error);
    }
  }

  const base = baseName(file?.name ?? "ascii");

  return (
    <div className="space-y-4">
      <FileDrop c={c} accept={IMG_ACCEPT} onFiles={(f) => open(f[0])} compact={!!src} hint={file ? `${file.name} · ${formatBytes(file.size)}` : undefined} sample={src ? undefined : async () => [await sampleFile("logo")]} sampleLabel={t.sample} />
      <ErrorText msg={err} />
      {grid && (
        <>
          <Controls>
            <Grow w="min-w-56">
              <Slider label={t.columns} value={cols} onChange={setCols} min={20} max={300} showValue thumbLabel={t.columns} />
            </Grow>
            <Select
              label={t.charset}
              value={set}
              onChange={setSet}
              containerClassName="w-40"
              options={[
                { value: "standard", label: t.setStandard },
                { value: "detailed", label: t.setDetailed },
                { value: "blocks", label: t.setBlocks },
                { value: "dots", label: t.setDots },
                { value: "binary", label: t.setBinary },
                { value: "custom", label: t.custom },
              ]}
            />
            {set === "custom" && (
              <div className="w-44">
                <Input label={t.customChars} value={custom} onChange={(e) => setCustom(e.target.value)} dir="ltr" className="font-mono" />
              </div>
            )}
            <Grow>
              <Slider label={t.contrast} value={contrast} onChange={setContrast} min={-100} max={100} showValue thumbLabel={t.contrast} />
            </Grow>
            <Grow>
              <Slider label={t.brightness} value={brightness} onChange={setBrightness} min={-100} max={100} showValue thumbLabel={t.brightness} />
            </Grow>
            <div>
              <span className="label">{t.page}</span>
              <Segmented label={t.page} value={dark} onChange={setDark} options={[{ value: "light", label: t.light }, { value: "dark", label: t.dark }]} />
            </div>
            <Check label={t.invert} v={invert} set={setInvert} />
            <Check label={t.color} v={color} set={setColor} />
          </Controls>
          <div className="panel space-y-3">
            <div className="overflow-auto rounded-xl border border-border bg-surface-section p-3">
              <canvas ref={view} className="mx-auto block h-auto max-w-full" role="img" aria-label={t.preview} />
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => download(toHtml(grid, color, isDark), `${base}-ascii.html`, "text/html;charset=utf-8")}>
                <Download size={15} aria-hidden="true" />
                HTML
              </Button>
              <Button
                variant="secondary"
                size="sm"
                className="gap-1.5"
                onClick={async () => download(await encode(paint(grid, color, isDark, 12), "image/png"), `${base}-ascii.png`)}
              >
                <Download size={15} aria-hidden="true" />
                PNG
              </Button>
            </div>
          </div>
          <Output value={text} c={c} label={t.text} filename={`${base}-ascii.txt`} rows={12} />
        </>
      )}
    </div>
  );
}

"use client";
import { useMemo, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { cn } from "@/lib/utils";
import { Check, CopyButton, DownloadButton, Field, MoreOptions, Panel, fmt, type ToolProps } from "./kit";
import { BIG, SMALL, glyph, type Bitmap } from "./_devdocs/fonts";
import { Chips } from "./_devdocs/ui";

type FontId = "block" | "shadow" | "hash" | "slant" | "small" | "dots";
type Comment = "none" | "hash" | "slashes" | "dashes" | "semicolon" | "block" | "html";

const FONTS: Record<FontId, { bitmap: Bitmap; ink: string; wide: boolean }> = {
  block: { bitmap: BIG, ink: "█", wide: true },
  shadow: { bitmap: BIG, ink: "█", wide: true },
  hash: { bitmap: BIG, ink: "#", wide: false },
  slant: { bitmap: BIG, ink: "#", wide: false },
  small: { bitmap: SMALL, ink: "█", wide: true },
  dots: { bitmap: BIG, ink: "o", wide: false },
};

/** Render one line of text to rows of characters. */
function renderLine(text: string, id: FontId, ink: string, wide: boolean) {
  const { bitmap } = FONTS[id];
  const cell = wide ? 2 : 1;
  // Build a boolean pixel grid first, so styles like shadow can look at neighbours.
  const grid: boolean[][] = Array.from({ length: bitmap.height }, () => []);
  [...text].forEach((ch, i) => {
    const g = glyph(bitmap, ch);
    if (i > 0) grid.forEach((row) => row.push(false));
    g.forEach((r, y) => [...r].forEach((px) => grid[y].push(px === "#")));
  });
  const shadow = id === "shadow";
  const h = bitmap.height + (shadow ? 1 : 0);
  const w = (grid[0]?.length ?? 0) + (shadow ? 1 : 0);
  const at = (x: number, y: number) => grid[y]?.[x] ?? false;
  const rows: string[] = [];
  for (let y = 0; y < h; y++) {
    let line = id === "slant" ? " ".repeat(h - 1 - y) : "";
    for (let x = 0; x < w; x++) {
      let ch = " ";
      if (at(x, y)) ch = ink;
      else if (shadow && at(x - 1, y - 1)) ch = "░";
      else if (id === "dots") ch = ".";
      line += ch.repeat(cell);
    }
    rows.push(line.replace(/\s+$/, ""));
  }
  return rows;
}

function lineWidth(text: string, id: FontId, wide: boolean) {
  const { bitmap } = FONTS[id];
  let w = 0;
  [...text].forEach((ch, i) => (w += glyph(bitmap, ch)[0].length + (i > 0 ? 1 : 0)));
  return (w + (id === "shadow" ? 1 : 0)) * (wide ? 2 : 1) + (id === "slant" ? bitmap.height : 0);
}

/** Split text into lines that fit the column limit, breaking at spaces (or inside a long word). */
function wrap(text: string, id: FontId, wide: boolean, max: number) {
  const out: string[] = [];
  for (const para of text.split(/\r?\n/)) {
    if (!max) {
      out.push(para);
      continue;
    }
    let cur = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const tryLine = cur ? cur + " " + word : word;
      if (lineWidth(tryLine, id, wide) <= max) {
        cur = tryLine;
        continue;
      }
      if (cur) out.push(cur);
      cur = "";
      let piece = "";
      for (const ch of word) {
        if (piece && lineWidth(piece + ch, id, wide) > max) {
          out.push(piece);
          piece = "";
        }
        piece += ch;
      }
      cur = piece;
    }
    out.push(cur);
  }
  return out;
}

function comment(lines: string[], kind: Comment) {
  const pre = { none: "", hash: "# ", slashes: "// ", dashes: "-- ", semicolon: "; ", block: " * ", html: "" }[kind];
  const body = lines.map((l) => (pre + l).replace(/\s+$/, ""));
  if (kind === "block") return ["/*", ...body, " */"];
  if (kind === "html") return ["<!--", ...body, "-->"];
  return body;
}

export default function AsciiBanner({ t, c }: ToolProps) {
  const [text, setText] = useState("Hello");
  const [font, setFont] = useState<FontId>("block");
  const [fill, setFill] = useState("");
  const [wideOverride, setWideOverride] = useState<boolean | null>(null);
  const [max, setMax] = useState<number | null>(80);
  const [cm, setCm] = useState<Comment>("none");

  const wide = wideOverride ?? FONTS[font].wide;
  const ink = [...fill.trim()][0] ?? FONTS[font].ink;

  const out = useMemo(() => {
    const lines = wrap(text, font, wide, max ?? 0);
    const rows: string[] = [];
    lines.forEach((l, i) => {
      if (i > 0) rows.push("");
      rows.push(...renderLine(l, font, ink, wide));
    });
    while (rows.length && !rows[rows.length - 1]) rows.pop();
    return comment(rows, cm).join("\n");
  }, [text, font, wide, ink, max, cm]);

  const widest = Math.max(0, ...out.split("\n").map((l) => [...l].length));

  const commentOptions = (["none", "hash", "slashes", "block", "dashes", "semicolon", "html"] as Comment[]).map((k) => ({
    value: k,
    ltr: k !== "none",
    title: k === "none" ? undefined : { hash: "Python, shell", slashes: "C, JS, Go", block: "C, CSS", dashes: "SQL, Lua", semicolon: "Lisp, INI", html: "HTML" }[k],
    label: k === "none" ? t.cNone : <span className="font-mono">{{ hash: "#", slashes: "//", block: "/* */", dashes: "--", semicolon: ";", html: "<!-- -->" }[k]}</span>,
  }));

  return (
    <div className="space-y-4">
      <Panel className="space-y-3">
        <Field label={t.text} htmlFor="ab-text" hint={t.textHint}>
          <textarea id="ab-text" rows={2} className="field resize-y text-lg" dir="ltr" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
        </Field>
        <MoreOptions c={c}>
          <div className="w-full sm:w-40">
            <NumberField label={t.width} value={max} onChange={setMax} min={0} max={400} step={10} allowEmpty suffix={t.cols} />
          </div>
          <Field label={t.fill} htmlFor="ab-fill" hint={t.fillHint} className="w-40">
            <input id="ab-fill" className="field font-mono" dir="ltr" maxLength={2} value={fill} onChange={(e) => setFill(e.target.value)} placeholder={FONTS[font].ink} />
          </Field>
          <Check label={t.wide} v={wide} set={(v) => setWideOverride(v)} />
        </MoreOptions>
      </Panel>

      <div>
      <span className="label" aria-hidden="true">{t.font}</span>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6" role="radiogroup" aria-label={t.font}>
        {(Object.keys(FONTS) as FontId[]).map((id) => {
          const sample = renderLine("Ab", id, FONTS[id].ink, FONTS[id].wide).join("\n");
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={font === id}
              onClick={() => {
                setFont(id);
                setWideOverride(null);
              }}
              className={cn(
                "min-w-0 rounded-xl border bg-surface-card p-2 text-start transition-colors focus-visible:shadow-focus focus-visible:outline-none",
                font === id ? "border-brand-primary bg-brand-primary-light/40" : "border-border hover:border-border-hover",
              )}
            >
              <pre dir="ltr" aria-hidden="true" className="h-10 overflow-hidden font-mono text-[5px] leading-[5.5px] text-text-primary">
                {sample}
              </pre>
              <span className="mt-1 block text-xs font-medium text-text-secondary">{t[`f_${id}`]}</span>
            </button>
          );
        })}
      </div>
      </div>

      <div className="min-w-0" aria-live="polite">
        <Chips label={t.comment} value={cm} onChange={setCm} options={commentOptions} className="mb-3" />
        <div className="mb-2 flex min-h-8 flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-medium text-text-primary">
            {c.output} <span className="ms-1 text-xs font-normal text-text-tertiary tabular-nums">{fmt(t.size, { w: widest, h: out ? out.split("\n").length : 0 })}</span>
          </span>
          <div className="flex flex-wrap gap-1.5">
            <DownloadButton data={out} filename="banner.txt" c={c} />
            <CopyButton text={out} c={c} variant="primary" />
          </div>
        </div>
        <pre dir="ltr" className="min-h-40 overflow-auto rounded-xl border border-border bg-surface-section p-4 font-mono text-[11px] leading-[1.15] text-text-primary sm:text-[13px]">
          {out || " "}
        </pre>
        {max ? null : <p className="mt-1 text-xs text-text-tertiary">{t.noLimit}</p>}
      </div>
    </div>
  );
}

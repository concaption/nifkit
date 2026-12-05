"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check as CheckIcon, Copy, Lock, Shuffle } from "@/components/icons";
import { Controls, CopyButton, DownloadButton, copyText, type ToolProps } from "./kit";
import { hslToRgb, luminance, rgbToHsl, toHex } from "./color";
import { randInt } from "./_utilities-2/num";

type Style = "any" | "pastel" | "vivid" | "dark" | "light" | "muted" | "gray";
type Col = { hex: string; locked: boolean };

const r = (a: number, b: number) => a + randInt(b - a + 1);

function make(style: Style, hue: number | null): string {
  const h = hue === null ? r(0, 359) : (hue + r(-15, 15) + 360) % 360;
  let s = r(0, 100), l = r(0, 100);
  if (style === "pastel") (s = r(55, 90)), (l = r(78, 90));
  else if (style === "vivid") (s = r(80, 100)), (l = r(45, 60));
  else if (style === "dark") (s = r(30, 90)), (l = r(10, 30));
  else if (style === "light") (s = r(30, 90)), (l = r(80, 95));
  else if (style === "muted") (s = r(10, 35)), (l = r(35, 70));
  else if (style === "gray") (s = 0), (l = r(5, 95));
  else if (hue === null) return "#" + [0, 0, 0].map(() => r(0, 255).toString(16).padStart(2, "0")).join("");
  return toHex({ ...hslToRgb(h, s, l), a: 1 });
}

function CopyIcon({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <IconButton
      label={label}
      size="sm"
      onClick={async () => {
        await copyText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1200);
      }}
    >
      {done ? <CheckIcon size={14} /> : <Copy size={14} />}
    </IconButton>
  );
}

function rgbOf(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return { r: n >> 16, g: (n >> 8) & 255, b: n & 255, a: 1 };
}

export default function RandomColor({ t, c }: ToolProps) {
  const [count, setCount] = useState<number | null>(6);
  const [style, setStyle] = useState<Style>("any");
  const [hue, setHue] = useState("any");
  const [cols, setCols] = useState<Col[]>([]);

  const gen = (keep = true) =>
    setCols((old) => {
      const n = Math.max(1, Math.min(48, count ?? 6));
      return Array.from({ length: n }, (_, i) => (keep && old[i]?.locked ? old[i] : { hex: make(style, hue === "any" ? null : Number(hue)), locked: false }));
    });
  useEffect(() => gen(true), [count, style, hue]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space" && !(e.target as HTMLElement).closest("input,textarea,button,[role=button],[role=listbox]")) {
        e.preventDefault();
        gen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const css = `:root {\n${cols.map((x, i) => `  --color-${i + 1}: ${x.hex};`).join("\n")}\n}\n`;
  const hues = [["any", t.anyHue], ["0", t.red], ["30", t.orange], ["55", t.yellow], ["120", t.green], ["180", t.cyan], ["220", t.blue], ["275", t.purple], ["320", t.pink]];

  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-full sm:w-32">
          <NumberField label={t.count} value={count} onChange={setCount} min={1} max={48} />
        </div>
        <Select
          label={t.style}
          value={style}
          onChange={(v) => setStyle(v as Style)}
          containerClassName="w-[calc(50%-0.5rem)] sm:w-40"
          options={(["any", "pastel", "vivid", "dark", "light", "muted", "gray"] as Style[]).map((v) => ({ value: v, label: t[v] }))}
        />
        <Select label={t.hue} value={hue} onChange={setHue} containerClassName="w-[calc(50%-0.5rem)] sm:w-40" options={hues.map(([value, label]) => ({ value, label }))} />
        <Button variant="primary" className="gap-1.5" onClick={() => gen(true)}>
          <Shuffle size={16} aria-hidden="true" />
          {c.generate}
        </Button>
      </Controls>
      <p className="text-sm text-text-tertiary">{t.hint}</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {cols.map((col, i) => {
          const rgb = rgbOf(col.hex);
          const hsl = rgbToHsl(rgb);
          const dark = luminance(rgb) < 0.4;
          const vals = [col.hex.toUpperCase(), `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`, `hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)`];
          return (
            <div key={i} className="overflow-hidden rounded-2xl border border-border bg-surface-card shadow-card">
              <div className="relative flex h-28 items-start justify-end p-2" style={{ background: col.hex }}>
                <IconButton
                  label={col.locked ? t.unlock : t.lock}
                  size="sm"
                  active={col.locked}
                  onClick={() => setCols((cs) => cs.map((x, j) => (j === i ? { ...x, locked: !x.locked } : x)))}
                  className={dark ? "text-white/80 hover:text-white" : "text-black/60 hover:text-black"}
                >
                  <Lock size={15} className={col.locked ? "" : "opacity-40"} />
                </IconButton>
              </div>
              <div className="space-y-1 p-3">
                {vals.map((v) => (
                  <div key={v} className="flex items-center justify-between gap-1">
                    <span className="truncate font-mono text-xs text-text-primary" dir="ltr">
                      {v}
                    </span>
                    <CopyIcon text={v} label={`${c.copy} ${v}`} />
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <CopyButton text={cols.map((x) => x.hex).join(", ")} c={c} />
        <DownloadButton data={css} filename="random-colors.css" c={c} label="CSS" />
      </div>
    </div>
  );
}

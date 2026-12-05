"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Lock, Unlock, Shuffle } from "@/components/icons";
import { Controls, MoreOptions, copyText, type ToolProps } from "./kit";
import { hex, mix, parseColor, randomColor, readableOn, rotateHue, scale, setLightness, toOklch, rgbToHsl, type RGB } from "./_design/color";
import { ColorField } from "./_design/ui";
import { Chips, CodeTabs } from "./_design/w2";

type Harmony = "complementary" | "analogous" | "triadic" | "tetradic" | "split" | "monochrome";
const HARM: Record<Harmony, number[]> = {
  complementary: [0, 180],
  analogous: [-30, 0, 30],
  triadic: [0, 120, 240],
  tetradic: [0, 90, 180, 270],
  split: [0, 150, 210],
  monochrome: [],
};
const WHITE: RGB = { r: 255, g: 255, b: 255, a: 1 };
const BLACK: RGB = { r: 0, g: 0, b: 0, a: 1 };

export default function PaletteGenerator({ t, c }: ToolProps) {
  const [base, setBase] = useState("#2563eb");
  const [harmony, setHarmony] = useState<Harmony>("triadic");
  const [locked, setLocked] = useState<Record<number, string>>({});
  const [salt, setSalt] = useState(0);
  const [name, setName] = useState("brand");
  const col = parseColor(base) ?? { r: 37, g: 99, b: 235, a: 1 };

  const harmonyColors = useMemo(() => {
    let list: RGB[];
    if (harmony === "monochrome") {
      const l = rgbToHsl(col).l;
      list = [-30, -15, 0, 15, 30].map((d) => setLightness(col, Math.max(8, Math.min(95, l + d))));
    } else list = HARM[harmony].map((d) => rotateHue(col, d));
    return list.map((x, i) => locked[i] ?? hex({ ...x, a: 1 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, harmony, locked, salt]);

  const shades = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8].map((k) => hex({ ...mix(col, BLACK, k), a: 1 }));
  const tints = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8].map((k) => hex({ ...mix(col, WHITE, k), a: 1 }));
  const sc = scale(col).map((s) => ({ step: s.step, hex: hex(s.color) }));
  const slug = name.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-") || "color";

  const out = (fmt: "css" | "scss" | "tailwind" | "json") => {
    if (fmt === "css") return `:root {\n${sc.map((s) => `  --${slug}-${s.step}: ${s.hex};`).join("\n")}\n${harmonyColors.map((h, i) => `  --${slug}-harmony-${i + 1}: ${h};`).join("\n")}\n}`;
    if (fmt === "scss") return `${sc.map((s) => `$${slug}-${s.step}: ${s.hex};`).join("\n")}\n${harmonyColors.map((h, i) => `$${slug}-harmony-${i + 1}: ${h};`).join("\n")}`;
    if (fmt === "tailwind") return `// tailwind.config.js\nmodule.exports = {\n  theme: {\n    extend: {\n      colors: {\n        "${slug}": {\n${sc.map((s) => `          ${s.step}: "${s.hex}",`).join("\n")}\n        },\n      },\n    },\n  },\n};\n\n/* Tailwind v4 (CSS) */\n@theme {\n${sc.map((s) => `  --color-${slug}-${s.step}: ${s.hex};`).join("\n")}\n}`;
    return JSON.stringify({ [slug]: Object.fromEntries(sc.map((s) => [s.step, s.hex])), harmony: harmonyColors, shades, tints }, null, 2);
  };

  const randomize = () => {
    setLocked({});
    setBase(hex(randomColor()));
    setSalt(salt + 1);
  };

  const [copied, setCopied] = useState<number | null>(null);
  const copyHex = async (i: number, h: string) => {
    await copyText(h);
    setCopied(i);
    setTimeout(() => setCopied((x) => (x === i ? null : x)), 1200);
  };

  return (
    <div className="space-y-4">
      <Controls>
        <ColorField label={t.base} value={base} onChange={setBase} className="w-full sm:w-60" />
        <Chips label={t.harmony} value={harmony} onChange={(v) => (setHarmony(v), setLocked({}))} options={(Object.keys(HARM) as Harmony[]).map((h) => ({ value: h, label: t[h] }))} className="flex-1" />
        <Button variant="secondary" className="gap-1.5" onClick={randomize}>
          <Shuffle size={15} aria-hidden="true" />
          {t.random}
        </Button>
      </Controls>

      <div className="flex h-44 overflow-hidden rounded-2xl border border-border sm:h-52" aria-live="polite">
        {harmonyColors.map((h, i) => (
          <div key={i} className="group flex min-w-0 flex-1 flex-col items-center justify-between gap-1 p-2" style={{ background: h, color: readableOn(parseColor(h)!) }}>
            <IconButton
              label={locked[i] ? t.unlock : t.lock}
              size="sm"
              variant="ghost"
              className={locked[i] ? "!text-current" : "!text-current opacity-60 group-hover:opacity-100"}
              onClick={() =>
                setLocked((l) => {
                  const n = { ...l };
                  if (n[i]) delete n[i];
                  else n[i] = h;
                  return n;
                })
              }
            >
              {locked[i] ? <Lock size={14} /> : <Unlock size={14} />}
            </IconButton>
            <div className="flex flex-col items-center gap-1">
              <button type="button" onClick={() => setBase(h)} className="rounded-full border border-current/30 px-2 py-0.5 text-[11px] font-medium touch:px-3 touch:py-1.5 touch:text-[12px] opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 touch:opacity-100">
                {t.useAsBase}
              </button>
              <button type="button" onClick={() => copyHex(i, h)} className="truncate rounded-md px-1.5 py-0.5 font-mono text-[12px] hover:bg-black/10 touch:py-1.5" dir="ltr" title={c.copy}>
                {copied === i ? c.copied : h}
              </button>
            </div>
          </div>
        ))}
      </div>
      <p className="text-xs text-text-tertiary">{t.pickHint}</p>

      <div className="panel space-y-3">
        <h2 className="text-sm font-medium text-text-primary">{t.scale}</h2>
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-11">
          {sc.map((s) => {
            const o = toOklch(parseColor(s.hex)!);
            return (
              <button key={s.step} type="button" onClick={() => setBase(s.hex)} className="overflow-hidden rounded-xl border border-border text-start transition-shadow hover:shadow-card" aria-label={`${s.step} ${s.hex}`}>
                <div className="h-12" style={{ background: s.hex }} />
                <div className="bg-surface-card px-2 py-1">
                  <div className="text-[12px] font-medium text-text-primary">{s.step}</div>
                  <div className="font-mono text-[11px] text-text-tertiary" dir="ltr">{s.hex}</div>
                  <div className="font-mono text-[10px] text-text-muted" dir="ltr">L {(o.l * 100).toFixed(0)}</div>
                </div>
              </button>
            );
          })}
        </div>
        <div className="grid gap-3 border-t border-border pt-3 lg:grid-cols-2">
          {[
            [t.tints, tints],
            [t.shades, shades],
          ].map(([label, list]) => (
            <div key={label as string}>
              <span className="label">{label as string}</span>
              <div className="flex h-10 overflow-hidden rounded-xl border border-border">
                {(list as string[]).map((h) => (
                  <button key={h} type="button" title={h} aria-label={h} onClick={() => setBase(h)} className="min-w-0 flex-1 transition-[flex] hover:flex-[1.6]" style={{ background: h }} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="panel space-y-3">
        <CodeTabs
          c={c}
          tabs={[
            { id: "css", label: "CSS", code: out("css"), filename: "palette.css" },
            { id: "scss", label: "SCSS", code: out("scss"), filename: "palette.scss" },
            { id: "tailwind", label: "Tailwind", code: out("tailwind"), filename: "palette.js" },
            { id: "json", label: "JSON", code: out("json"), filename: "palette.json" },
          ]}
        />
        <MoreOptions c={c}>
          <div className="w-48">
            <label className="label" htmlFor="pg-name">{t.name}</label>
            <input id="pg-name" className="field font-mono" dir="ltr" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
        </MoreOptions>
      </div>
    </div>
  );
}

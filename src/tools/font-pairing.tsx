"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Switch } from "@/components/ui/Switch";
import { ArrowLeftRight, Shuffle } from "@/components/icons";
import { Controls, Segmented, type ToolProps } from "./kit";
import { CodeOut } from "./_design/ui";

type Cat = "sans" | "serif" | "display" | "mono" | "system";
const FONTS: { name: string; cat: Cat; weights: number[]; stack?: string }[] = [
  { name: "Inter", cat: "sans", weights: [400, 600, 700] },
  { name: "Roboto", cat: "sans", weights: [400, 500, 700] },
  { name: "Open Sans", cat: "sans", weights: [400, 600, 700] },
  { name: "Lato", cat: "sans", weights: [400, 700, 900] },
  { name: "Montserrat", cat: "sans", weights: [400, 600, 800] },
  { name: "Poppins", cat: "sans", weights: [400, 600, 700] },
  { name: "Work Sans", cat: "sans", weights: [400, 600, 700] },
  { name: "DM Sans", cat: "sans", weights: [400, 500, 700] },
  { name: "Manrope", cat: "sans", weights: [400, 600, 800] },
  { name: "Nunito", cat: "sans", weights: [400, 700, 800] },
  { name: "Source Sans 3", cat: "sans", weights: [400, 600, 700] },
  { name: "IBM Plex Sans", cat: "sans", weights: [400, 500, 700] },
  { name: "Space Grotesk", cat: "sans", weights: [400, 500, 700] },
  { name: "Playfair Display", cat: "serif", weights: [400, 700, 900] },
  { name: "Merriweather", cat: "serif", weights: [400, 700, 900] },
  { name: "Lora", cat: "serif", weights: [400, 600, 700] },
  { name: "Libre Baskerville", cat: "serif", weights: [400, 700] },
  { name: "EB Garamond", cat: "serif", weights: [400, 600, 700] },
  { name: "Source Serif 4", cat: "serif", weights: [400, 600, 700] },
  { name: "DM Serif Display", cat: "serif", weights: [400] },
  { name: "Cormorant Garamond", cat: "serif", weights: [400, 600, 700] },
  { name: "Crimson Pro", cat: "serif", weights: [400, 600, 700] },
  { name: "Fraunces", cat: "serif", weights: [400, 600, 800] },
  { name: "Oswald", cat: "display", weights: [400, 600, 700] },
  { name: "Bebas Neue", cat: "display", weights: [400] },
  { name: "Abril Fatface", cat: "display", weights: [400] },
  { name: "Archivo Black", cat: "display", weights: [400] },
  { name: "Syne", cat: "display", weights: [400, 700, 800] },
  { name: "JetBrains Mono", cat: "mono", weights: [400, 700] },
  { name: "IBM Plex Mono", cat: "mono", weights: [400, 600] },
  { name: "System UI", cat: "system", weights: [400, 600, 700], stack: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" },
  { name: "Georgia", cat: "system", weights: [400, 700], stack: "Georgia, 'Times New Roman', serif" },
];
const PAIRS: [string, string][] = [
  ["Playfair Display", "Source Sans 3"],
  ["Montserrat", "Merriweather"],
  ["Oswald", "Open Sans"],
  ["Poppins", "Lora"],
  ["DM Serif Display", "DM Sans"],
  ["Space Grotesk", "Inter"],
  ["Fraunces", "Work Sans"],
  ["Bebas Neue", "Lato"],
  ["Abril Fatface", "Roboto"],
  ["Libre Baskerville", "Montserrat"],
  ["Cormorant Garamond", "Manrope"],
  ["Syne", "IBM Plex Sans"],
  ["Archivo Black", "Crimson Pro"],
  ["EB Garamond", "Nunito"],
  ["Inter", "Source Serif 4"],
  ["Space Grotesk", "JetBrains Mono"],
  ["Merriweather", "Open Sans"],
  ["Lato", "Lora"],
];
const find = (n: string) => FONTS.find((f) => f.name === n)!;
const stackOf = (n: string) => {
  const f = find(n);
  if (f.stack) return f.stack;
  const generic = f.cat === "serif" ? "serif" : f.cat === "mono" ? "monospace" : "sans-serif";
  return `"${f.name}", ${generic}`;
};
const googleUrl = (names: string[]) => {
  const fams = [...new Set(names)].filter((n) => !find(n).stack).map((n) => `family=${n.replace(/ /g, "+")}:wght@${find(n).weights.join(";")}`);
  return fams.length ? `https://fonts.googleapis.com/css2?${fams.join("&")}&display=swap` : "";
};

export default function FontPairing({ t, c }: ToolProps) {
  const [head, setHead] = useState(PAIRS[0][0]);
  const [body, setBody] = useState(PAIRS[0][1]);
  const [load, setLoad] = useState(false);
  const [hSize, setHSize] = useState(44);
  const [bSize, setBSize] = useState(17);
  const [hWeight, setHWeight] = useState("700");
  const [lh, setLh] = useState(1.6);
  const [title, setTitle] = useState(t.sampleHeading);
  const [text, setText] = useState(t.sampleBody);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const url = googleUrl([head, body]);

  useEffect(() => {
    if (!load || !url) return;
    const id = "fp-google-fonts";
    let el = document.getElementById(id) as HTMLLinkElement | null;
    if (!el) {
      el = document.createElement("link");
      el.id = id;
      el.rel = "stylesheet";
      document.head.appendChild(el);
    }
    el.href = url;
  }, [load, url]);
  useEffect(() => () => document.getElementById("fp-google-fonts")?.remove(), []);

  const hw = find(head).weights;
  const weight = hw.includes(+hWeight) ? hWeight : String(hw[hw.length - 1]);
  const opts = (FONTS.map((f) => ({ value: f.name, label: `${f.name} (${t[f.cat]})` })));
  const css = `${url ? `/* HTML */\n<link rel="preconnect" href="https://fonts.googleapis.com">\n<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n<link href="${url}" rel="stylesheet">\n\n/* or CSS */\n@import url("${url}");\n\n` : ""}h1, h2, h3 {\n  font-family: ${stackOf(head)};\n  font-weight: ${weight};\n}\n\nbody {\n  font-family: ${stackOf(body)};\n  font-size: ${bSize}px;\n  line-height: ${lh};\n}`;
  const dark = theme === "dark";

  return (
    <div className="space-y-4">
      <Controls>
        <Select label={t.heading} value={head} onChange={setHead} options={opts} searchable containerClassName="w-64" />
        <Select label={t.body} value={body} onChange={setBody} options={opts} searchable containerClassName="w-64" />
        <Button variant="secondary" className="gap-1.5" onClick={() => (setHead(body), setBody(head))}>
          <ArrowLeftRight size={15} aria-hidden="true" />
          {t.swap}
        </Button>
        <Button
          variant="secondary"
          className="gap-1.5"
          onClick={() => {
            const p = PAIRS[Math.floor(Math.random() * PAIRS.length)];
            setHead(p[0]);
            setBody(p[1]);
          }}
        >
          <Shuffle size={15} aria-hidden="true" />
          {t.random}
        </Button>
      </Controls>
      <div className="panel space-y-1">
        <Switch checked={load} onChange={setLoad} label={t.loadFonts} />
        <p className="text-xs text-text-tertiary">{t.loadNote}</p>
      </div>
      <div className="panel">
        <h2 className="mb-2 text-sm font-medium text-text-primary">{t.curated}</h2>
        <div className="flex flex-wrap gap-2">
          {PAIRS.map(([a, b]) => (
            <Button key={a + b} size="sm" variant={a === head && b === body ? "primary" : "secondary"} onClick={() => (setHead(a), setBody(b))}>
              {a} + {b}
            </Button>
          ))}
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <div className="min-w-0 rounded-2xl border border-border p-6 sm:p-10" style={{ background: dark ? "#111113" : "#ffffff", color: dark ? "#f4f4f5" : "#18181b" }}>
          <div className="mb-2 font-mono text-[11px] opacity-60" dir="ltr">{head} / {body}</div>
          <h2 contentEditable suppressContentEditableWarning dir="auto" className="break-words outline-none" style={{ fontFamily: stackOf(head), fontSize: hSize, fontWeight: +weight, lineHeight: 1.15 }} onBlur={(e) => setTitle(e.currentTarget.textContent ?? "")}>
            {title}
          </h2>
          <p contentEditable suppressContentEditableWarning dir="auto" className="mt-4 whitespace-pre-wrap break-words outline-none" style={{ fontFamily: stackOf(body), fontSize: bSize, lineHeight: lh }} onBlur={(e) => setText(e.currentTarget.textContent ?? "")}>
            {text}
          </p>
          <h3 dir="auto" className="mt-8 break-words" style={{ fontFamily: stackOf(head), fontSize: Math.round(hSize * 0.55), fontWeight: +weight, lineHeight: 1.2 }}>
            {t.sampleSub}
          </h3>
          <p dir="auto" className="mt-3 break-words" style={{ fontFamily: stackOf(body), fontSize: bSize, lineHeight: lh }}>
            {t.sampleBody2}
          </p>
          <p className="mt-6 opacity-70" style={{ fontFamily: stackOf(body), fontSize: bSize * 0.85, lineHeight: lh }}>
            ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789
          </p>
        </div>
        <div className="panel space-y-4">
          <Segmented label={t.theme} value={theme} onChange={setTheme} options={[{ value: "light", label: t.light }, { value: "dark", label: t.dark }]} />
          <Slider label={t.headingSize} value={hSize} onChange={setHSize} min={20} max={96} showValue formatValue={(v) => `${v}px`} thumbLabel={t.headingSize} />
          <Slider label={t.bodySize} value={bSize} onChange={setBSize} min={12} max={28} showValue formatValue={(v) => `${v}px`} thumbLabel={t.bodySize} />
          <Slider label={t.lineHeight} value={lh} onChange={setLh} min={1} max={2.2} step={0.05} showValue formatValue={(v) => v.toFixed(2)} thumbLabel={t.lineHeight} />
          <Select label={t.headingWeight} value={weight} onChange={setHWeight} options={hw.map((w) => ({ value: String(w), label: String(w) }))} />
          <p className="text-xs text-text-tertiary">{t.editHint}</p>
        </div>
      </div>
      <CodeOut code={css} c={c} label={t.code} filename="fonts.css" />
    </div>
  );
}

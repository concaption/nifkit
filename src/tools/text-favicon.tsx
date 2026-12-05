"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Check, Segmented, type ToolProps } from "./kit";
import { ColorField } from "./_design/ui";
import { shapePath, type Painter, type Shape } from "./_design/b-ico";
import { FaviconResult } from "./_design/b-favicon";

const FONTS: Record<string, string> = {
  sans: "system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif",
  serif: "Georgia, 'Times New Roman', serif",
  mono: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace",
  rounded: "ui-rounded, 'SF Pro Rounded', 'Arial Rounded MT Bold', system-ui, sans-serif",
  condensed: "'Arial Narrow', 'Roboto Condensed', 'Helvetica Neue', sans-serif",
  display: "Impact, 'Arial Black', sans-serif",
};
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export default function TextFavicon({ t, c }: ToolProps) {
  const [text, setText] = useState("A");
  const [font, setFont] = useState("sans");
  const [weight, setWeight] = useState("700");
  const [fg, setFg] = useState("#ffffff");
  const [useBg, setUseBg] = useState(true);
  const [bg, setBg] = useState("#2563eb");
  const [shape, setShape] = useState<Shape>("rounded");
  const [sizePct, setSizePct] = useState(62);
  const [dy, setDy] = useState(0);
  const [appName, setAppName] = useState("My App");

  const label = [...text.trim()].slice(0, 3).join("") || " ";
  const family = FONTS[font];
  const painter: Painter = useMemo(
    () => (ctx, size, opaque) => {
      ctx.save();
      shapePath(ctx, size, shape);
      ctx.clip();
      if (useBg || opaque) {
        ctx.fillStyle = useBg ? bg : "#ffffff";
        ctx.fillRect(0, 0, size, size);
      }
      ctx.fillStyle = fg;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      let fs = (size * sizePct) / 100;
      ctx.font = `${weight} ${fs}px ${family}`;
      const w = ctx.measureText(label).width;
      if (w > size * 0.92) {
        fs *= (size * 0.92) / w;
        ctx.font = `${weight} ${fs}px ${family}`;
      }
      const m = ctx.measureText(label);
      const asc = m.actualBoundingBoxAscent || fs * 0.7, desc = m.actualBoundingBoxDescent || 0;
      ctx.textBaseline = "alphabetic";
      ctx.fillText(label, size / 2, size / 2 + (asc - desc) / 2 + (size * dy) / 100);
      ctx.restore();
    },
    [label, family, weight, fg, useBg, bg, shape, sizePct, dy],
  );
  const svg = useMemo(() => {
    const clip = shape === "circle" ? `<circle cx="50" cy="50" r="50"` : `<rect width="100" height="100"${shape === "rounded" ? ` rx="22"` : ""}`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${useBg ? `${clip} fill="${bg}"/>` : ""}<text x="50" y="${50 + dy}" dy=".35em" text-anchor="middle" font-family="${esc(family)}" font-weight="${weight}" font-size="${sizePct}" fill="${fg}">${esc(label)}</text></svg>`;
  }, [shape, useBg, bg, dy, family, weight, sizePct, fg, label]);

  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-end gap-4">
        <div className="w-40">
          <Input label={t.text} value={text} onChange={(e) => setText(e.target.value)} dir="auto" maxLength={8} />
        </div>
        <Select label={t.font} value={font} onChange={setFont} containerClassName="w-44" options={Object.keys(FONTS).map((k) => ({ value: k, label: t["font_" + k] ?? k }))} />
        <Select label={t.weight} value={weight} onChange={setWeight} containerClassName="w-36" options={["400", "500", "600", "700", "800", "900"].map((w) => ({ value: w, label: w }))} />
        <ColorField className="w-52" label={t.textColor} value={fg} onChange={setFg} />
      </div>
      <div className="panel flex flex-wrap items-end gap-4">
        <Check label={t.fillBg} v={useBg} set={setUseBg} />
        {useBg && <ColorField className="w-52" label={t.bgColor} value={bg} onChange={setBg} />}
        <div>
          <span className="label">{t.shape}</span>
          <Segmented<Shape> label={t.shape} value={shape} onChange={setShape} options={[{ value: "square", label: t.square }, { value: "rounded", label: t.rounded }, { value: "circle", label: t.circle }]} />
        </div>
        <div className="min-w-44 flex-1">
          <Slider label={t.textSize} value={sizePct} onChange={setSizePct} min={20} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.textSize} />
        </div>
        <div className="min-w-44 flex-1">
          <Slider label={t.offset} value={dy} onChange={setDy} min={-20} max={20} showValue formatValue={(v) => `${v}%`} thumbLabel={t.offset} />
        </div>
        <div className="w-52">
          <Input label={t.appName} value={appName} onChange={(e) => setAppName(e.target.value)} dir="auto" />
        </div>
      </div>
      <FaviconResult painter={painter} deps={[painter]} t={t} c={c} appName={appName} themeColor={useBg ? bg : "#ffffff"} svg={svg} />
      <p className="text-xs text-text-tertiary">{t.tip}</p>
    </div>
  );
}

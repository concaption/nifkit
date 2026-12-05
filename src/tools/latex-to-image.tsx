"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { Download } from "@/components/icons";
import { Check, Controls, ErrorText, PaneHeader, Segmented, download, fmt, type ToolProps } from "./kit";
import { svgToPng, texToSvg } from "./_latex/mathjax";
import { splitEquations } from "./_latex/split";
import { ColorInput } from "./_latex/ui";

const SAMPLE = `E = mc^2
\\int_0^\\infty e^{-x^2}\\,dx = \\frac{\\sqrt{\\pi}}{2}
\\sum_{n=1}^{\\infty} \\frac{1}{n^2} = \\frac{\\pi^2}{6}
\\nabla \\times \\mathbf{B} = \\mu_0 \\mathbf{J} + \\mu_0 \\varepsilon_0 \\frac{\\partial \\mathbf{E}}{\\partial t}
\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}^{-1} = \\frac{1}{ad-bc}\\begin{pmatrix} d & -b \\\\ -c & a \\end{pmatrix}`;

type Item = { tex: string; svg?: string; w?: number; h?: number; error?: string };
type Fmt = "png" | "svg";

export default function LatexToImage({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const [display, setDisplay] = useState(true);
  const [color, setColor] = useState("#000000");
  const [transparent, setTransparent] = useState(true);
  const [bg, setBg] = useState("#ffffff");
  const [padding, setPadding] = useState(8);
  const [scale, setScale] = useState(4);
  const [format, setFormat] = useState<Fmt>("png");
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [zipping, setZipping] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const eqs = useMemo(() => splitEquations(text).slice(0, 200), [text]);

  useEffect(() => {
    let live = true;
    const id = setTimeout(async () => {
      setLoading(true);
      const out: Item[] = [];
      for (const tex of eqs) {
        try {
          const r = await texToSvg(tex, { display, color, padding, background: transparent ? null : bg });
          out.push({ tex, svg: r.svg, w: r.width, h: r.height });
        } catch (e) {
          out.push({ tex, error: e instanceof Error ? e.message : String(e) });
        }
      }
      if (live) {
        setItems(out);
        setLoading(false);
      }
    }, 250);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [eqs, display, color, padding, transparent, bg]);

  const name = (i: number) => `equation-${String(i + 1).padStart(2, "0")}.${format}`;

  async function blobOf(it: Item): Promise<Blob> {
    if (format === "svg") return new Blob([it.svg!], { type: "image/svg+xml" });
    return svgToPng(it.svg!, it.w!, it.h!, scale);
  }

  async function downloadOne(i: number) {
    const it = items[i];
    if (!it?.svg) return;
    download(await blobOf(it), name(i), format === "svg" ? "image/svg+xml" : "image/png");
  }

  async function downloadAll() {
    setZipping(true);
    setErr(null);
    try {
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      const list: string[] = [];
      for (let i = 0; i < items.length; i++) {
        if (!items[i].svg) continue;
        zip.file(name(i), await blobOf(items[i]));
        list.push(`${name(i)}\t${items[i].tex.replace(/\s+/g, " ")}`);
      }
      zip.file("equations.txt", list.join("\n") + "\n");
      download(await zip.generateAsync({ type: "blob" }), "equations.zip", "application/zip");
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setZipping(false);
    }
  }

  const ok = items.filter((i) => i.svg).length;

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          label={t.format}
          showLabel
          value={format}
          onChange={setFormat}
          options={[
            { value: "png", label: "PNG" },
            { value: "svg", label: "SVG" },
          ]}
        />
        <Segmented
          label={t.mode}
          showLabel
          value={display ? "display" : "inline"}
          onChange={(v) => setDisplay(v === "display")}
          options={[
            { value: "display", label: t.display },
            { value: "inline", label: t.inline },
          ]}
        />
        <ColorInput label={t.color} value={color} onChange={setColor} />
        <Check label={t.transparent} v={transparent} set={setTransparent} />
        {!transparent && <ColorInput label={t.background} value={bg} onChange={setBg} />}
        <div className="w-44">
          <Slider label={t.padding} min={0} max={48} step={2} value={padding} onChange={setPadding} showValue formatValue={(v) => `${v} px`} />
        </div>
        {format === "png" && (
          <div className="w-44">
            <Slider label={t.scale} min={1} max={10} step={1} value={scale} onChange={setScale} showValue formatValue={(v) => `${v}x`} />
          </div>
        )}
      </Controls>

      <div>
        <PaneHeader label={t.input} htmlFor="l2i-in">
          <Button type="button" size="sm" variant="ghost" disabled={!text} onClick={() => setText("")}>
            {c.clear}
          </Button>
        </PaneHeader>
        <textarea id="l2i-in" className="code-field min-h-40" dir="ltr" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} />
        <p className="mt-1 text-xs text-text-tertiary">{t.inputHint}</p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-text-secondary" aria-live="polite">
          {loading ? c.processing : fmt(t.count, { n: ok, total: items.length })}
        </p>
        <Button type="button" variant="primary" className="gap-1.5" isLoading={zipping} disabled={!ok || loading} onClick={downloadAll}>
          <Download size={15} aria-hidden="true" />
          {t.downloadZip}
        </Button>
      </div>
      <ErrorText msg={err} />

      <ul className="grid gap-3 sm:grid-cols-2">
        {items.map((it, i) => (
          <li key={i} className="panel flex min-w-0 flex-col gap-3">
            <div className="flex min-h-24 items-center justify-center overflow-auto rounded-xl border border-border p-3" style={{ backgroundColor: transparent ? "#ffffff" : bg, backgroundImage: transparent ? "repeating-conic-gradient(#e5e7eb 0% 25%, #ffffff 0% 50%)" : undefined, backgroundSize: "16px 16px" }}>
              {it.svg ? <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(it.svg)}`} alt={it.tex} className="max-w-full" style={{ height: Math.min(it.h! * 1.5, 220) }} /> : <p className="text-sm text-semantic-error">{it.error}</p>}
            </div>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate text-xs text-text-tertiary" dir="ltr" title={it.tex}>
                {it.tex}
              </code>
              <Button type="button" size="sm" variant="secondary" className="gap-1.5" disabled={!it.svg} onClick={() => downloadOne(i)}>
                <Download size={15} aria-hidden="true" />
                {format.toUpperCase()}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { Download, Link as LinkIcon } from "@/components/icons";
import { Check, Controls, CopyButton, ErrorText, Panel, PaneHeader, Segmented, copyText, download, fmt, type ToolProps } from "./kit";
import { renderTex, texToMathml } from "./_latex/katex";
import { svgToPng, texToSvg } from "./_latex/mathjax";
import { ColorInput, Palette, insertAtCaret, useKatex } from "./_latex/ui";

const SAMPLE = "x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}";
type Wrap = "none" | "dollar" | "display" | "equation";

function wrapTex(tex: string, w: Wrap, display: boolean) {
  if (w === "none") return tex;
  if (w === "equation") return `\\begin{equation}\n  ${tex}\n\\end{equation}`;
  if (w === "display" || display) return `\\[ ${tex} \\]`;
  return `$${tex}$`;
}

function readHash() {
  if (typeof window === "undefined") return null;
  const m = window.location.hash.match(/(?:^#|&)eq=([^&]*)/);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return null;
  }
}

export default function LatexEquationEditor({ t, c }: ToolProps) {
  const [tex, setTex] = useState(SAMPLE);
  const [display, setDisplay] = useState(true);
  const [wrap, setWrap] = useState<Wrap>("none");
  const [color, setColor] = useState("#000000");
  const [transparent, setTransparent] = useState(true);
  const [bg, setBg] = useState("#ffffff");
  const [scale, setScale] = useState(4);
  const [busy, setBusy] = useState<"" | "svg" | "png">("");
  const [exportErr, setExportErr] = useState<string | null>(null);
  const [linkDone, setLinkDone] = useState(false);
  const ta = useRef<HTMLTextAreaElement>(null);
  const k = useKatex();

  useEffect(() => {
    const h = readHash();
    if (h) setTex(h);
  }, []);

  const r = useMemo(() => (k ? renderTex(k, tex, display) : null), [k, tex, display]);
  const mathml = useMemo(() => {
    if (!k || !tex.trim()) return "";
    try {
      return texToMathml(k, tex, display);
    } catch {
      return "";
    }
  }, [k, tex, display]);

  async function exportAs(kind: "svg" | "png") {
    setBusy(kind);
    setExportErr(null);
    try {
      const { svg, width, height } = await texToSvg(tex, { display, color, padding: 8, background: transparent ? null : bg });
      if (kind === "svg") download(svg, "equation.svg", "image/svg+xml");
      else download(await svgToPng(svg, width, height, scale), "equation.png", "image/png");
    } catch (e) {
      setExportErr(fmt(t.exportError, { msg: e instanceof Error ? e.message : String(e) }));
    } finally {
      setBusy("");
    }
  }

  async function share() {
    const url = `${location.origin}${location.pathname}${location.search}#eq=${encodeURIComponent(tex)}`;
    history.replaceState(null, "", url);
    await copyText(url);
    setLinkDone(true);
    setTimeout(() => setLinkDone(false), 1500);
  }

  // Show where the parse error is: the source around the error position with a marker.
  const errAt = r?.error && r.pos != null ? r.pos : null;

  return (
    <div className="space-y-4">
      <Controls>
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
        <Segmented
          label={t.copyAs}
          showLabel
          value={wrap}
          onChange={setWrap}
          options={[
            { value: "none", label: t.wrapNone },
            { value: "dollar", label: "$ $" },
            { value: "display", label: "\\[ \\]" },
            { value: "equation", label: "equation" },
          ]}
        />
        <Button type="button" variant="secondary" className="gap-1.5" onClick={share}>
          <LinkIcon size={15} aria-hidden="true" />
          {linkDone ? c.copied : t.shareLink}
        </Button>
      </Controls>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-4">
          <div>
            <PaneHeader label={t.source} htmlFor="eq-src">
              <Button type="button" size="sm" variant="ghost" disabled={!tex} onClick={() => setTex("")}>
                {c.clear}
              </Button>
              <CopyButton text={wrapTex(tex, wrap, display)} c={c} label={t.copyLatex} />
            </PaneHeader>
            <textarea id="eq-src" ref={ta} className="code-field min-h-32" dir="ltr" spellCheck={false} value={tex} onChange={(e) => setTex(e.target.value)} />
            {r?.error && (
              <div role="alert" className="mt-2 space-y-1">
                <p className="text-sm text-semantic-error">{r.error}</p>
                {errAt != null && (
                  <pre className="overflow-x-auto rounded-lg bg-surface-section p-2 font-mono text-xs text-text-secondary" dir="ltr">
                    {tex.slice(Math.max(0, errAt - 30), errAt)}
                    <mark className="rounded bg-semantic-error/20 text-semantic-error">{tex.slice(errAt, errAt + 1) || " "}</mark>
                    {tex.slice(errAt + 1, errAt + 30)}
                  </pre>
                )}
              </div>
            )}
          </div>
          <Panel>
            <Palette k={k} t={t} onInsert={(s) => insertAtCaret(ta, tex, setTex, s)} />
          </Panel>
        </div>

        <div className="min-w-0 space-y-4">
          <div>
            <PaneHeader label={t.preview} />
            <div className="flex min-h-40 items-center justify-center overflow-x-auto rounded-2xl border border-border bg-white p-6 text-[22px] text-black" style={{ color }}>
              {r ? <div dir="ltr" className="max-w-full" dangerouslySetInnerHTML={{ __html: r.html }} /> : <span className="text-sm text-text-tertiary">{c.processing}</span>}
            </div>
          </div>

          <Panel className="space-y-4">
            <div className="flex flex-wrap items-start gap-4">
              <ColorInput label={t.color} value={color} onChange={setColor} />
              <Check label={t.transparent} v={transparent} set={setTransparent} />
              {!transparent && <ColorInput label={t.background} value={bg} onChange={setBg} />}
            </div>
            <Slider label={t.pngScale} min={1} max={10} step={1} value={scale} onChange={setScale} showValue formatValue={(v) => `${v}x`} />
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="primary" className="gap-1.5" isLoading={busy === "png"} disabled={!tex.trim() || !!busy} onClick={() => exportAs("png")}>
                <Download size={15} aria-hidden="true" />
                PNG
              </Button>
              <Button type="button" variant="secondary" className="gap-1.5" isLoading={busy === "svg"} disabled={!tex.trim() || !!busy} onClick={() => exportAs("svg")}>
                <Download size={15} aria-hidden="true" />
                SVG
              </Button>
              <CopyButton text={mathml} c={c} label={t.copyMathml} />
            </div>
            <p className="text-xs text-text-tertiary">{t.exportHint}</p>
            <ErrorText msg={exportErr} />
          </Panel>
        </div>
      </div>
    </div>
  );
}

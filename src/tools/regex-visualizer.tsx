"use client";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Download } from "@/components/icons";
import { Controls, ErrorText, Field, Segmented, download, fmt, type ToolProps } from "./kit";
import { parseRegex, splitLiteral, RegexSyntaxError } from "./_explain/regex";
import { DARK, LIGHT, railroad } from "./_explain/railroad";

const EXAMPLES: [string, string][] = [
  ["email", "^[\\w.+-]+@[\\w-]+(\\.[\\w-]+)*\\.[a-z]{2,}$"],
  ["phone", "^\\+?\\d{1,3}[ -]?\\(?\\d{3}\\)?[ -]?\\d{3}-?\\d{4}$"],
  ["time", "^(?:[01]\\d|2[0-3]):[0-5]\\d(?::[0-5]\\d)?$"],
  ["ipv4", "^((25[0-5]|2[0-4]\\d|1?\\d?\\d)\\.){3}(25[0-5]|2[0-4]\\d|1?\\d?\\d)$"],
  ["semver", "^(?<major>0|[1-9]\\d*)\\.(?<minor>0|[1-9]\\d*)\\.(?<patch>0|[1-9]\\d*)(?:-(?<pre>[\\w.-]+))?$"],
];

export default function RegexVisualizer({ t }: ToolProps) {
  const [pattern, setPattern] = useState(EXAMPLES[0][1]);
  const [flags, setFlags] = useState("i");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [zoom, setZoom] = useState(100);
  const [busy, setBusy] = useState(false);
  const dp = useDeferredValue(pattern);
  useEffect(() => {
    if (document.documentElement.classList.contains("dark")) setTheme("dark");
  }, []);
  const res = useMemo(() => {
    const lit = splitLiteral(dp);
    const src = lit ? lit.src : dp;
    const fl = lit ? lit.flags : flags.replace(/[^dgimsuvy]/g, "");
    try {
      const { ast } = parseRegex(src, fl);
      return railroad(ast, t, theme === "dark" ? DARK : LIGHT, fl);
    } catch (e) {
      return { err: e instanceof RegexSyntaxError && e.pos >= 0 ? fmt(t.errAt, { msg: e.message, pos: e.pos + 1 }) : e instanceof Error ? e.message : String(e) };
    }
  }, [dp, flags, theme, t]);

  async function png() {
    if (!("svg" in res)) return;
    setBusy(true);
    try {
      const url = URL.createObjectURL(new Blob([res.svg], { type: "image/svg+xml" }));
      const img = new Image();
      await new Promise<void>((ok, bad) => {
        img.onload = () => ok();
        img.onerror = () => bad(new Error("image"));
        img.src = url;
      });
      const scale = 2;
      const cv = document.createElement("canvas");
      cv.width = res.w * scale;
      cv.height = res.h * scale;
      const ctx = cv.getContext("2d")!;
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      const blob = await new Promise<Blob | null>((r) => cv.toBlob(r, "image/png"));
      if (blob) download(blob, "regex-diagram.png");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.pattern} htmlFor="rv-p" className="min-w-0 flex-1 basis-72">
          <input id="rv-p" className="field font-mono" dir="ltr" spellCheck={false} value={pattern} onChange={(e) => setPattern(e.target.value)} placeholder="/^\d+$/" />
        </Field>
        <Field label={t.flags} htmlFor="rv-f">
          <input id="rv-f" className="field w-24 font-mono" dir="ltr" spellCheck={false} value={flags} onChange={(e) => setFlags(e.target.value)} placeholder="gim" />
        </Field>
        <Select
          label={t.examples}
          value=""
          placeholder={t.pick}
          onChange={(v) => {
            const ex = EXAMPLES.find((e) => e[0] === v);
            if (ex) setPattern(ex[1]);
          }}
          options={EXAMPLES.map(([id]) => ({ value: id, label: t["ex_" + id] }))}
        />
      </Controls>
      {"err" in res ? (
        <ErrorText msg={res.err} />
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-4">
            <Segmented label={t.theme} value={theme} onChange={setTheme} options={[{ value: "light", label: t.light }, { value: "dark", label: t.dark }]} />
            <div className="w-48">
              <Slider label={t.zoom} min={40} max={200} step={10} value={zoom} onChange={setZoom} showValue formatValue={(v) => `${v}%`} thumbLabel={t.zoom} />
            </div>
            <div className="ms-auto flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => download(res.svg, "regex-diagram.svg", "image/svg+xml")}>
                <Download size={15} aria-hidden="true" />
                SVG
              </Button>
              <Button size="sm" variant="secondary" className="gap-1.5" isLoading={busy} onClick={png}>
                <Download size={15} aria-hidden="true" />
                PNG
              </Button>
            </div>
          </div>
          <div className="overflow-auto rounded-2xl border border-border" dir="ltr">
            <div
              role="img"
              aria-label={fmt(t.diagramOf, { p: pattern })}
              style={{ width: (res.w * zoom) / 100, height: (res.h * zoom) / 100 }}
              className="[&>svg]:h-full [&>svg]:w-full"
              dangerouslySetInnerHTML={{ __html: res.svg }}
            />
          </div>
          <p className="text-xs text-text-tertiary">{t.legend}</p>
        </>
      )}
    </div>
  );
}

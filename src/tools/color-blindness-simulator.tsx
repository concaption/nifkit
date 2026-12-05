"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Download } from "@/components/icons";
import { FileDrop, PaneHeader, Segmented, baseName, type ToolProps } from "./kit";
import { cvdFn, hex, parseColor, type CVD } from "./_design/color";
import { canvasBlob } from "./_design/ui";
import { CVD_TYPES, fileToCanvas, saveBlob, simulate } from "./_design/b-img";
import { samplePhoto } from "./_design/sample";

type Mode = "image" | "palette";
const DEFAULT_PALETTE = "#e11d48\n#f97316\n#facc15\n#22c55e\n#06b6d4\n#3b82f6\n#8b5cf6";

export default function ColorBlindnessSimulator({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("image");
  const [file, setFile] = useState<File | null>(null);
  const [views, setViews] = useState<{ kind: CVD | "normal"; url: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [dl, setDl] = useState<CVD>("deuteranopia");
  const [saving, setSaving] = useState(false);
  const [pal, setPal] = useState(DEFAULT_PALETTE);

  useEffect(() => {
    if (!file) return;
    let live = true;
    const made: string[] = [];
    setViews([]);
    setBusy(true);
    (async () => {
      const base = await fileToCanvas(file, 520);
      const ctx = base.getContext("2d")!;
      const out: { kind: CVD | "normal"; url: string }[] = [];
      const push = async (kind: CVD | "normal", cv: HTMLCanvasElement) => {
        const u = URL.createObjectURL(await canvasBlob(cv, "image/jpeg", 0.9));
        made.push(u);
        out.push({ kind, url: u });
      };
      await push("normal", base);
      for (const kind of CVD_TYPES) {
        if (!live) return;
        const img = ctx.getImageData(0, 0, base.width, base.height);
        await simulate(img, kind);
        const cv = document.createElement("canvas");
        cv.width = base.width;
        cv.height = base.height;
        cv.getContext("2d")!.putImageData(img, 0, 0);
        await push(kind, cv);
        if (live) setViews([...out]);
      }
    })()
      .catch(() => live && setViews([]))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
      made.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [file]);

  const save = async () => {
    if (!file) return;
    setSaving(true);
    try {
      const cv = await fileToCanvas(file);
      const ctx = cv.getContext("2d")!;
      const img = ctx.getImageData(0, 0, cv.width, cv.height);
      await simulate(img, dl);
      ctx.putImageData(img, 0, 0);
      saveBlob(await canvasBlob(cv), `${baseName(file.name)}-${dl}.png`);
    } finally {
      setSaving(false);
    }
  };

  const colors = pal
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => parseColor(s))
    .filter((x): x is NonNullable<typeof x> => !!x)
    .slice(0, 24);
  const label = (k: string) => t[k] ?? k;

  return (
    <div className="space-y-4">
      <Segmented<Mode> label={t.mode} value={mode} onChange={setMode} options={[{ value: "image", label: t.image }, { value: "palette", label: t.palette }]} />
      {mode === "image" ? (
        !file ? (
          <>
            <FileDrop accept="image/*" c={c} hint={t.dropHint} onFiles={(f) => setFile(f[0])} sample={async () => [await samplePhoto()]} sampleLabel={t.trySample} />
          </>
        ) : (
          <>
            <div className="panel flex flex-wrap items-end gap-4">
              <Select label={t.downloadType} value={dl} onChange={(v) => setDl(v as CVD)} containerClassName="w-60" options={CVD_TYPES.map((k) => ({ value: k, label: label(k) }))} />
              <Button type="button" className="gap-1.5" onClick={save} isLoading={saving}>
                <Download size={15} aria-hidden="true" />
                {t.downloadFull}
              </Button>
              <Button type="button" variant="secondary" onClick={() => (setFile(null), setViews([]))}>
                {c.change}
              </Button>
            </div>
            {busy && !views.length && <p className="text-sm text-text-tertiary">{c.processing}</p>}
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              {views.map((v) => (
                <figure key={v.kind} className="panel min-w-0 space-y-2 p-2 sm:p-3">
                  <img src={v.url} alt={label(v.kind)} className="w-full rounded-lg border border-border object-contain" />
                  <figcaption>
                    <span className="block text-sm font-medium text-text-primary">{label(v.kind)}</span>
                    <span className="block text-xs text-text-tertiary">{label(v.kind + "Info")}</span>
                  </figcaption>
                </figure>
              ))}
            </div>
          </>
        )
      ) : (
        <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
          <div className="min-w-0">
            <PaneHeader label={t.colorsLabel} htmlFor="cvd-pal" />
            <textarea id="cvd-pal" className="code-field min-h-72" dir="ltr" spellCheck={false} value={pal} onChange={(e) => setPal(e.target.value)} />
            <p className="mt-1 text-xs text-text-tertiary">{t.colorsHint}</p>
          </div>
          <div className="min-w-0 space-y-3 overflow-x-auto">
            {(["normal", ...CVD_TYPES] as const).map((k) => {
              const f = k === "normal" ? null : cvdFn(k);
              return (
                <div key={k} className="min-w-0">
                  <div className="mb-1 flex flex-wrap items-baseline gap-x-2">
                    <span className="text-sm font-medium text-text-primary">{label(k)}</span>
                    <span className="text-xs text-text-tertiary">{label(k + "Info")}</span>
                  </div>
                  <div className="flex h-12 overflow-hidden rounded-xl border border-border">
                    {colors.map((col, i) => {
                      const s = f ? f(col.r, col.g, col.b) : [col.r, col.g, col.b];
                      const h = hex({ r: s[0], g: s[1], b: s[2], a: 1 });
                      return <div key={i} className="min-w-6 flex-1" style={{ background: h }} title={h} />;
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}

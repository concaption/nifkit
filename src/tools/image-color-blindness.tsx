"use client";
import { useEffect, useRef, useState } from "react";
import { Slider } from "@/components/ui/Slider";
import { IconButton } from "@/components/ui/IconButton";
import { Download } from "@/components/icons";
import { Controls, ErrorText, FileDrop, baseName, download, type ToolProps } from "./kit";
import { encode, loadImg, toCanvas } from "./_image-2/canvas";
import { simulateCvd, type Cvd } from "./_image-2/filters";
import { Grow, IMG_ACCEPT } from "./_image-2/ui";
import { sampleFile } from "./_image-2/sample";
import { Button } from "@/components/ui/Button";

const TYPES: (Cvd | "normal")[] = ["normal", "protanopia", "deuteranopia", "tritanopia", "achromatopsia"];

function View({ src, type, severity, t, onSave }: { src: HTMLCanvasElement; type: Cvd | "normal"; severity: number; t: Record<string, string>; onSave: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const id = setTimeout(() => {
      const out = type === "normal" ? src : simulateCvd(src, type, severity);
      const v = ref.current!;
      v.width = out.width;
      v.height = out.height;
      v.getContext("2d")!.drawImage(out, 0, 0);
    }, 30);
    return () => clearTimeout(id);
  }, [src, type, severity]);
  return (
    <figure className="min-w-0 rounded-2xl border border-border bg-surface-card p-3 shadow-xs">
      <figcaption className="mb-2 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-medium text-text-primary">{t[type]}</div>
          <div className="text-xs text-text-tertiary">{t[type + "Desc"]}</div>
        </div>
        <IconButton label={t.downloadView} variant="secondary" size="sm" onClick={onSave}>
          <Download aria-hidden="true" />
        </IconButton>
      </figcaption>
      <canvas ref={ref} className="block h-auto w-full rounded-lg" role="img" aria-label={t[type]} />
    </figure>
  );
}

export default function ImageColorBlindness({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [full, setFull] = useState<HTMLCanvasElement | null>(null);
  const [prev, setPrev] = useState<HTMLCanvasElement | null>(null);
  const [severity, setSeverity] = useState(100);
  const [err, setErr] = useState<string | null>(null);

  async function open(f?: File) {
    if (!f) return;
    try {
      const img = await loadImg(f);
      setFull(toCanvas(img));
      setPrev(toCanvas(img, 900));
      setFile(f);
      setErr(null);
    } catch {
      setErr(c.error);
    }
  }

  async function save(type: Cvd | "normal") {
    if (!full || !file) return;
    const out = type === "normal" ? full : simulateCvd(full, type, severity / 100);
    download(await encode(out, "image/png"), `${baseName(file.name)}-${type}.png`);
  }

  return (
    <div className="space-y-4">
      {!prev ? (
        <FileDrop c={c} accept={IMG_ACCEPT} onFiles={(f) => open(f[0])} sample={async () => [await sampleFile("chart")]} sampleLabel={t.sample} />
      ) : (
        <>
          <Controls>
            <Grow w="min-w-64">
              <Slider label={t.severity} value={severity} onChange={setSeverity} min={10} max={100} step={10} showValue formatValue={(v) => `${v}%`} thumbLabel={t.severity} />
            </Grow>
            <Button variant="secondary" onClick={() => (setPrev(null), setFull(null), setFile(null))}>
              {c.change}
            </Button>
          </Controls>
          <p className="text-xs text-text-tertiary">{t.severityHint}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {TYPES.map((ty) => (
              <View key={ty} src={prev} type={ty} severity={severity / 100} t={t} onSave={() => save(ty)} />
            ))}
          </div>
        </>
      )}
      <ErrorText msg={err} />
    </div>
  );
}

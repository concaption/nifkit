"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Slider } from "@/components/ui/Slider";
import { ArrowDown, ArrowUp, Trash2 } from "@/components/icons";
import { Check, ErrorText, FileDrop, Segmented, fmt, formatBytes, type ToolProps, fmtCount } from "./kit";
import { AUDIO_ACCEPT, AudioResult, ProgressBar } from "./_media/ui";
import { sampleAudioParts } from "./_media/sample";
import { conform, dbToGain, decodeAudio, fade, fmtTime, gain, joinWith, loudness, seconds, type Pcm } from "./_media/audio";

type Item = { id: number; file: File; pcm: Pcm | null; failed?: boolean };
let nextId = 1;

export default function AudioJoiner({ t, c }: ToolProps) {
  const [items, setItems] = useState<Item[]>([]);
  const [mode, setMode] = useState<"gap" | "xfade">("gap");
  const [gap, setGap] = useState(0);
  const [xf, setXf] = useState(1);
  const [match, setMatch] = useState(false);
  const [fin, setFin] = useState(0);
  const [fout, setFout] = useState(0);
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState(0);
  const [out, setOut] = useState<Pcm | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function add(files: File[]) {
    const fresh = files.map((file) => ({ id: nextId++, file, pcm: null as Pcm | null }));
    setItems((l) => [...l, ...fresh]);
    for (const it of fresh) {
      try {
        const pcm = await decodeAudio(it.file);
        setItems((l) => l.map((x) => (x.id === it.id ? { ...x, pcm } : x)));
      } catch {
        setItems((l) => l.map((x) => (x.id === it.id ? { ...x, failed: true } : x)));
      }
    }
  }
  const move = (i: number, d: number) =>
    setItems((l) => {
      const n = [...l];
      [n[i], n[i + d]] = [n[i + d], n[i]];
      return n;
    });

  async function join() {
    const ready = items.filter((i) => i.pcm).map((i) => i.pcm!);
    if (ready.length < 2) return;
    setBusy(true);
    setErr(null);
    setProg(0);
    try {
      const rate = Math.max(...ready.map((p) => p.rate));
      const chs = Math.min(2, Math.max(...ready.map((p) => p.ch.length)));
      const parts: Pcm[] = [];
      for (let i = 0; i < ready.length; i++) {
        let p = await conform(ready[i], rate, chs);
        if (match) {
          const L = loudness(p);
          if (isFinite(L)) p = gain(p, dbToGain(-16 - L), true);
        }
        parts.push(p);
        setProg((i + 1) / (ready.length + 1));
      }
      let res = joinWith(parts, mode === "gap" ? gap : -xf);
      if (fin || fout) res = fade(res, fin, fout, "scurve");
      setOut(res);
    } catch {
      setErr(c.error);
    }
    setBusy(false);
  }

  const total = items.reduce((s, i) => s + (i.pcm ? seconds(i.pcm) : 0), 0);
  const sec = (v: number) => `${v.toFixed(1)} s`;
  return (
    <div className="space-y-4">
      <FileDrop accept={AUDIO_ACCEPT} multiple onFiles={add} c={c} hint={t.audioHint} compact={items.length > 0} sample={items.length ? undefined : sampleAudioParts} />
      {items.length > 0 && (
        <ul className="panel divide-y divide-border p-0">
          {items.map((it, i) => (
            <li key={it.id} className="flex items-center gap-3 px-4 py-2.5">
              <span className="w-6 text-sm text-text-tertiary tabular-nums">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium text-text-primary" dir="auto">
                  {it.file.name}
                </div>
                <div className="text-xs text-text-tertiary tabular-nums" dir="ltr">
                  {it.failed ? <span className="text-semantic-error">{t.decodeFailed}</span> : it.pcm ? `${fmtTime(seconds(it.pcm))} · ${it.pcm.rate} Hz · ${it.pcm.ch.length} ch` : t.decoding} · {formatBytes(it.file.size)}
                </div>
              </div>
              <IconButton label={c.moveUp} size="sm" disabled={i === 0} onClick={() => move(i, -1)}>
                <ArrowUp size={15} />
              </IconButton>
              <IconButton label={c.moveDown} size="sm" disabled={i === items.length - 1} onClick={() => move(i, 1)}>
                <ArrowDown size={15} />
              </IconButton>
              <IconButton label={c.remove} size="sm" variant="danger" onClick={() => setItems((l) => l.filter((x) => x.id !== it.id))}>
                <Trash2 size={15} />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      {items.length > 0 && (
        <div className="panel flex flex-wrap items-end gap-4">
          <div>
            <span className="label">{t.between}</span>
            <Segmented
              label={t.between}
              value={mode}
              onChange={setMode}
              options={[
                { value: "gap", label: t.gap },
                { value: "xfade", label: t.crossfade },
              ]}
            />
          </div>
          <div className="min-w-48 flex-1">
            {mode === "gap" ? (
              <Slider label={t.gapLength} value={gap} onChange={setGap} min={0} max={10} step={0.1} showValue formatValue={sec} thumbLabel={t.gapLength} />
            ) : (
              <Slider label={t.xfadeLength} value={xf} onChange={setXf} min={0.1} max={10} step={0.1} showValue formatValue={sec} thumbLabel={t.xfadeLength} />
            )}
          </div>
          <div className="min-w-40 flex-1">
            <Slider label={t.fadeIn} value={fin} onChange={setFin} min={0} max={10} step={0.1} showValue formatValue={sec} thumbLabel={t.fadeIn} />
          </div>
          <div className="min-w-40 flex-1">
            <Slider label={t.fadeOut} value={fout} onChange={setFout} min={0} max={10} step={0.1} showValue formatValue={sec} thumbLabel={t.fadeOut} />
          </div>
          <Check label={t.matchLevels} v={match} set={setMatch} />
        </div>
      )}
      {items.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" isLoading={busy} disabled={items.filter((i) => i.pcm).length < 2} onClick={join}>
            {t.join}
          </Button>
          <span className="text-sm text-text-secondary">{fmtCount(t, "summary", items.length, { d: fmtTime(total) })}</span>
        </div>
      )}
      {busy && <ProgressBar value={prog} />}
      <ErrorText msg={err} />
      {out && <AudioResult pcm={out} t={t} c={c} name="joined" />}
    </div>
  );
}

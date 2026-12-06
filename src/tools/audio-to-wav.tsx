"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Download, Trash2 } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { ErrorText, MoreOptions, Segmented, baseName, download, fmt, formatBytes, useUrlState, type ToolProps } from "./kit";
import { DecodeError, decodeAudio, fmtTime, resample, seconds, toMono, type Pcm } from "./_media/audio";
import { convertToWav, encodeWav, type WavBits } from "./_media/encode";
import { sampleAudioParts } from "./_media/sample";
import { AUDIO_ACCEPT, MediaDrop, ProgressBar, statusText } from "./_media/ui";
import type { Status } from "./_media/ffmpeg";

type Item = { id: number; file: File; state: "wait" | "busy" | "done" | "error"; out?: Blob; info?: string; msg?: string };
const RATES = ["keep", "8000", "16000", "22050", "44100", "48000", "96000"];
let nextId = 1;

export default function AudioToWav({ t, c }: ToolProps) {
  const [items, setItems] = useState<Item[]>([]);
  const [bits, setBits] = useState<"16" | "24" | "32">("16");
  const [rate, setRate] = useState("keep");
  const [chs, setChs] = useState("keep");
  const [status, setStatus] = useState<Status | null>(null);
  const [zipBusy, setZipBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const running = useRef(false);
  const gen = useRef(0);
  useUrlState({
    bits: { value: bits, set: (x) => ["16", "24", "32"].includes(x) && setBits(x as "16"), default: "16" },
    rate: { value: rate, set: (x) => RATES.includes(x) && setRate(x), default: "keep" },
  });

  // Settings changed: convert everything again.
  useEffect(() => {
    gen.current++;
    setItems((l) => l.map((i) => ({ ...i, state: "wait", out: undefined, msg: undefined })));
  }, [bits, rate, chs]);

  // Work through the queue one file at a time.
  useEffect(() => {
    if (running.current) return;
    const next = items.find((i) => i.state === "wait");
    if (!next) return;
    running.current = true;
    const g = gen.current;
    // A result made with settings that changed meanwhile is dropped (the item is already queued again).
    const upd = (p: Partial<Item>) => g === gen.current && setItems((l) => l.map((i) => (i.id === next.id ? { ...i, ...p } : i)));
    upd({ state: "busy" });
    (async () => {
      try {
        let p: Pcm;
        try {
          p = await decodeAudio(next.file);
        } catch (e) {
          if (!(e instanceof DecodeError)) throw e;
          // The browser cannot read this format: let the converter decode it.
          p = await decodeAudio(await convertToWav(next.file, next.file.name, setStatus));
          setStatus(null);
        }
        if (chs === "mono") p = { ch: [toMono(p)], rate: p.rate };
        else if (chs === "stereo" && p.ch.length === 1) p = { ch: [p.ch[0], p.ch[0]], rate: p.rate };
        if (rate !== "keep") p = await resample(p, +rate);
        const out = encodeWav(p, +bits as WavBits);
        const ch = p.ch.length === 1 ? t.mono : p.ch.length === 2 ? t.stereo : `${p.ch.length} ch`;
        upd({ state: "done", out, info: `${fmtTime(seconds(p))} · ${p.rate} Hz · ${ch} · ${bits}-bit` });
      } catch {
        setStatus(null);
        upd({ state: "error", msg: t.decodeFailed });
      }
      running.current = false;
      setItems((l) => [...l]);
    })();
  }, [items, bits, rate, chs, t]);

  const done = items.filter((i) => i.out);
  const busy = items.some((i) => i.state === "busy" || i.state === "wait");
  const add = (fs: File[]) => setItems((l) => [...l, ...fs.map((file) => ({ id: nextId++, file, state: "wait" as const }))]);
  const outName = (f: File) => `${baseName(f.name)}.wav`;

  async function zipAll() {
    setZipBusy(true);
    setErr(null);
    try {
      const JSZip = (await import("jszip")).default;
      const z = new JSZip();
      const used = new Set<string>();
      for (const i of done) {
        let n = outName(i.file);
        for (let k = 2; used.has(n); k++) n = `${baseName(i.file.name)}-${k}.wav`;
        used.add(n);
        z.file(n, i.out!);
      }
      download(await z.generateAsync({ type: "blob", compression: "STORE" }), "wav-files.zip");
    } catch {
      setErr(c.error);
    }
    setZipBusy(false);
  }

  return (
    <div className="space-y-4">
      <MediaDrop accept={AUDIO_ACCEPT} multiple onFiles={add} c={c} hint={t.audioHint} make={() => sampleAudioParts()} label={c.trySample} />
      <div className="panel flex flex-wrap items-end gap-4">
        <div>
          <span className="label">{t.bitDepth}</span>
          <Segmented
            label={t.bitDepth}
            value={bits}
            onChange={setBits}
            options={[
              { value: "16", label: "16-bit" },
              { value: "24", label: "24-bit" },
              { value: "32", label: t.float32 },
            ]}
          />
        </div>
        <MoreOptions c={c}>
          <Select label={t.sampleRate} value={rate} onChange={setRate} containerClassName="w-44" options={RATES.map((r) => ({ value: r, label: r === "keep" ? t.keep : `${r} Hz` }))} />
          <Select
            label={t.channels}
            value={chs}
            onChange={setChs}
            containerClassName="w-40"
            options={[
              { value: "keep", label: t.keep },
              { value: "mono", label: t.mono },
              { value: "stereo", label: t.stereo },
            ]}
          />
        </MoreOptions>
        <p className="w-full text-xs text-text-tertiary">{t.wavNote}</p>
      </div>
      {status && <ProgressBar value={status.progress} label={statusText(t, status)} />}
      {items.length > 0 && (
        <div className="panel space-y-2" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium text-text-primary">{fmt(t.countDone, { n: done.length, total: items.length })}</span>
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" onClick={() => setItems([])}>
                {c.clear}
              </Button>
              {done.length > 1 && (
                <Button size="sm" variant="primary" className="gap-1.5" isLoading={zipBusy} disabled={busy} onClick={zipAll}>
                  <Download size={14} aria-hidden="true" />
                  {c.downloadAll}
                </Button>
              )}
            </div>
          </div>
          <ul className="divide-y divide-border">
            {items.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <div className="min-w-0 flex-1 basis-48">
                  <p className="truncate text-sm font-medium text-text-primary" dir="auto">
                    {outName(i.file)}
                  </p>
                  <p className="text-xs text-text-tertiary tabular-nums" dir="ltr">
                    {i.state === "done" && i.out ? `${formatBytes(i.file.size)} → ${formatBytes(i.out.size)} · ${i.info}` : i.state === "error" ? "" : formatBytes(i.file.size)}
                  </p>
                  {i.state === "error" && <ErrorText msg={i.msg} />}
                  {(i.state === "busy" || i.state === "wait") && <p className="text-xs text-text-tertiary">{i.state === "busy" ? t.converting : t.waiting}</p>}
                </div>
                {i.out && (
                  <Button size="sm" variant={done.length === 1 ? "primary" : "secondary"} className="gap-1.5" onClick={() => download(i.out!, outName(i.file))}>
                    <Download size={14} aria-hidden="true" />
                    {c.download}
                  </Button>
                )}
                <IconButton label={c.remove} size="sm" onClick={() => setItems((l) => l.filter((x) => x.id !== i.id))}>
                  <Trash2 size={14} />
                </IconButton>
              </li>
            ))}
          </ul>
        </div>
      )}
      <ErrorText msg={err} />
    </div>
  );
}

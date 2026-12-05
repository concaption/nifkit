"use client";
import { useEffect, useMemo, useState } from "react";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { Check, ErrorText, Panel, baseName, download, fmt, type ToolProps } from "./kit";
import { fade, fmtTime, gain, peak, seconds, slice, type Pcm } from "./_media/audio";
import { encodeAudio, encodeWav } from "./_media/encode";
import { runFfmpeg, type Status } from "./_media/ffmpeg";
import { AudioSource, ConverterNote, PlayButton, ProgressBar, TimeInput, Waveform, statusText, useAudioFile, usePcmPlayer } from "./_media/ui";
import { Chips } from "./_image-3/ui";

const LENGTHS = ["15", "20", "25", "30", "40"];

/** AAC in an iPod-flavoured MP4 container: what iPhone expects in a .m4r ringtone. */
async function toM4r(p: Pcm, onStatus: (s: Status) => void, onProgress: (x: number) => void) {
  return runFfmpeg({
    inputs: [{ name: "in.wav", data: encodeWav(p, 16) }],
    args: ["-i", "@in/in.wav", "-vn", "-c:a", "aac", "-b:a", "192k", "-f", "ipod"],
    output: "out.m4r",
    mime: "audio/x-m4r",
    duration: seconds(p),
    onStatus,
    onProgress,
  });
}

export default function RingtoneMaker({ t, c }: ToolProps) {
  const a = useAudioFile();
  const [sel, setSel] = useState<[number, number]>([0, 30]);
  const [len, setLen] = useState<string | null>("30");
  const [fin, setFin] = useState(1);
  const [fout, setFout] = useState(2);
  const [norm, setNorm] = useState(true);
  const [status, setStatus] = useState<Status | null>(null);
  const [prog, setProg] = useState<number | null>(null);
  const [busy, setBusy] = useState<"m4r" | "mp3" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const total = a.pcm ? seconds(a.pcm) : 0;

  // New file: start where songs usually get going (a fifth in), clamped to the length.
  useEffect(() => {
    if (!a.pcm) return;
    const L = Math.min(30, seconds(a.pcm));
    const s0 = seconds(a.pcm) > 60 ? Math.round(seconds(a.pcm) * 0.2) : 0;
    setSel([s0, Math.min(seconds(a.pcm), s0 + L)]);
    setLen("30");
  }, [a.pcm]);

  const pickLen = (v: string) => {
    setLen(v);
    const L = Math.min(+v, total);
    setSel(([s]) => {
      const start = Math.max(0, Math.min(s, total - L));
      return [start, start + L];
    });
  };
  const dur = sel[1] - sel[0];

  const clip = useMemo(() => {
    if (!a.pcm || dur <= 0.2) return null;
    let p = slice(a.pcm, sel[0], sel[1]);
    if (norm) {
      const pk = peak(p);
      if (pk > 0) p = gain(p, Math.pow(10, -1 / 20) / pk);
    }
    return fade(p, Math.min(fin, dur / 2), Math.min(fout, dur / 2), "scurve");
  }, [a.pcm, sel, dur, fin, fout, norm]);
  const pl = usePcmPlayer(clip);

  async function save(kind: "m4r" | "mp3") {
    if (!clip || !a.file) return;
    setBusy(kind);
    setErr(null);
    setProg(0);
    const onProgress = (x: number) => {
      setStatus(null);
      setProg(x);
    };
    try {
      const blob = kind === "m4r" ? await toM4r(clip, setStatus, onProgress) : await encodeAudio(clip, "mp3-192", setStatus, onProgress);
      download(blob, `${baseName(a.file.name)}-ringtone.${kind}`);
    } catch {
      setErr(t.encodeFailed);
    }
    setStatus(null);
    setProg(null);
    setBusy(null);
  }

  return (
    <div className="space-y-4">
      <AudioSource
        a={a}
        t={t}
        c={c}
        selection={sel}
        onSelect={(s) => {
          setSel(s);
          setLen(LENGTHS.find((l) => Math.abs(+l - (s[1] - s[0])) < 0.05) ?? null);
        }}
      />
      {a.pcm && (
        <>
          <Panel className="space-y-4">
            <Chips label={t.length} showLabel value={len} onChange={pickLen} options={LENGTHS.map((l) => ({ value: l, label: `${l} s` }))} />
            <div className="flex flex-wrap items-end gap-4">
              <TimeInput
                label={t.start}
                value={sel[0]}
                max={total}
                onChange={(v) => {
                  const L = Math.min(dur, total - v);
                  setSel([v, v + L]);
                }}
              />
              <TimeInput label={t.end} value={sel[1]} max={total} onChange={(v) => setSel(([s]) => [Math.min(s, v), Math.max(s, v)])} />
              <span className="pb-2.5 text-sm text-text-secondary tabular-nums" dir="ltr">
                {fmt(t.clipLength, { s: dur.toFixed(1) })}
              </span>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Slider label={t.fadeIn} value={fin} onChange={setFin} min={0} max={5} step={0.5} showValue formatValue={(v) => `${v} s`} thumbLabel={t.fadeIn} />
              <Slider label={t.fadeOut} value={fout} onChange={setFout} min={0} max={5} step={0.5} showValue formatValue={(v) => `${v} s`} thumbLabel={t.fadeOut} />
            </div>
            <Check label={t.normalize} v={norm} set={setNorm} />
            {dur > 40 && <p className="text-sm text-semantic-warning">{t.tooLong}</p>}
          </Panel>
          {clip && (
            <Panel className="space-y-3" aria-live="polite">
              <div className="text-sm font-medium text-text-primary">{t.ringtone}</div>
              <Waveform pcm={clip} playhead={pl.pos} onSeek={(x) => (pl.playing ? pl.play(x) : pl.setPos(x))} label={t.ringtone} height={70} />
              <div className="flex flex-wrap items-center gap-3">
                <PlayButton t={t} playing={pl.playing} onPlay={() => pl.play(pl.pos ?? 0)} onStop={pl.stop} />
                <span className="text-sm text-text-secondary tabular-nums" dir="ltr">
                  {fmtTime(seconds(clip))}
                </span>
                <div className="ms-auto flex flex-wrap gap-2">
                  <Button variant="primary" className="gap-1.5" isLoading={busy === "m4r"} disabled={!!busy} onClick={() => save("m4r")}>
                    <Download size={15} aria-hidden="true" />
                    {t.saveM4r}
                  </Button>
                  <Button variant="secondary" className="gap-1.5" isLoading={busy === "mp3"} disabled={!!busy} onClick={() => save("mp3")}>
                    <Download size={15} aria-hidden="true" />
                    {t.saveMp3}
                  </Button>
                </div>
              </div>
              {prog != null && <ProgressBar value={status ? status.progress : prog} label={status ? statusText(t, status) : fmt(t.encoding, { p: Math.round(prog * 100) })} />}
              {!busy && <ConverterNote t={t} />}
              <ErrorText msg={err} />
            </Panel>
          )}
          <Panel className="space-y-2 text-sm text-text-secondary">
            <p className="font-medium text-text-primary">{t.howTitle}</p>
            <p>{t.howIphone}</p>
            <p>{t.howAndroid}</p>
          </Panel>
        </>
      )}
    </div>
  );
}

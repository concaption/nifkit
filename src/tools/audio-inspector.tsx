"use client";
import { useEffect, useMemo, useState } from "react";
import { Stat, Stats, formatBytes, type ToolProps } from "./kit";
import { AudioSource, useAudioFile } from "./_media/ui";
import { fmtTime, gainToDb, loudness, seconds, type Pcm } from "./_media/audio";
import { probe, type Probe, type Row } from "./_media/probe";
import { InfoTable, ProbeTables } from "./_media/InfoTable";

const db = (v: number) => (isFinite(v) ? `${v.toFixed(1)}` : "-∞");

function analyse(p: Pcm) {
  const perCh = p.ch.map((c) => {
    let pk = 0,
      sum = 0,
      sq = 0,
      clip = 0,
      quiet = 0;
    for (let i = 0; i < c.length; i++) {
      const v = c[i];
      const a = Math.abs(v);
      if (a > pk) pk = a;
      sum += v;
      sq += v * v;
      if (a >= 0.999) clip++;
      if (a < 0.001) quiet++;
    }
    const n = c.length || 1;
    return { peak: pk, rms: Math.sqrt(sq / n), dc: sum / n, clip, quiet: quiet / n };
  });
  const peak = Math.max(...perCh.map((c) => c.peak));
  const rms = Math.sqrt(perCh.reduce((s, c) => s + c.rms * c.rms, 0) / perCh.length);
  return { perCh, peak, rms, lufs: loudness(p), clip: perCh.reduce((s, c) => s + c.clip, 0), quiet: perCh.reduce((s, c) => s + c.quiet, 0) / perCh.length };
}

export default function AudioInspector({ t, c }: ToolProps) {
  const [info, setInfo] = useState<Probe | null>(null);
  const a = useAudioFile();
  useEffect(() => {
    setInfo(null);
    if (a.file) probe(a.file).then(setInfo, () => setInfo(null));
  }, [a.file]);
  const st = useMemo(() => (a.pcm ? analyse(a.pcm) : null), [a.pcm]);
  const chName = (i: number, n: number) => (n === 2 ? (i ? t.right : t.left) : `${t.channel} ${i + 1}`);
  const file = a.file;
  const fileRows: Row[] = file
    ? [
        [t.fileName, file.name],
        [t.fileType, file.type || "-"],
        [t.fileSize, `${formatBytes(file.size)} (${file.size.toLocaleString()} B)`],
        ...(a.pcm ? ([[t.avgBitrate, `${Math.round((file.size * 8) / seconds(a.pcm) / 1000)} kbps`]] as Row[]) : []),
        ...(file.lastModified ? ([[t.modified, new Date(file.lastModified).toLocaleString()]] as Row[]) : []),
      ]
    : [];
  return (
    <div className="space-y-4">
      <AudioSource a={a} t={t} c={c} />
      {a.pcm && st && (
        <>
          <Stats>
            <Stat label={t.duration} value={<span dir="ltr">{fmtTime(seconds(a.pcm), 3)}</span>} />
            <Stat label={t.sampleRate} value={`${a.pcm.rate} Hz`} />
            <Stat label={t.channels} value={a.pcm.ch.length} />
            <Stat label={t.peak} value={<span dir="ltr">{db(gainToDb(st.peak))} dBFS</span>} />
            <Stat label={t.rms} value={<span dir="ltr">{db(gainToDb(st.rms))} dBFS</span>} />
            <Stat label={t.loudness} value={<span dir="ltr">{db(st.lufs)} LUFS</span>} />
            <Stat label={t.crest} value={<span dir="ltr">{db(gainToDb(st.peak) - gainToDb(st.rms))} dB</span>} hint={t.crestHint} />
            <Stat label={t.clipped} value={st.clip.toLocaleString()} hint={st.clip ? t.clippedHint : undefined} />
          </Stats>
          {a.pcm.ch.length > 1 && (
            <InfoTable
              title={t.perChannel}
              t={t}
              rows={st.perCh.map((ch, i) => [chName(i, st.perCh.length), `${t.peak} ${db(gainToDb(ch.peak))} dBFS · ${t.rms} ${db(gainToDb(ch.rms))} dBFS · DC ${(ch.dc * 100).toFixed(3)}%`] as Row)}
            />
          )}
        </>
      )}
      {file && (
        <div className="grid gap-4 lg:grid-cols-2">
          <InfoTable title={t.file} rows={fileRows} t={t} />
          {info && <ProbeTables p={info} t={t} />}
        </div>
      )}
      {a.pcm && st && <p className="text-xs text-text-tertiary">{t.decodedNote}</p>}
    </div>
  );
}

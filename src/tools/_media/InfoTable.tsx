"use client";
import type { Probe, Row } from "./probe";

type T = Record<string, string>;
/** Translate a probe label ("Sample rate") through t ("p_Samplerate"), falling back to English. */
export const plabel = (t: T, s: string) => t["p_" + s.replace(/[^A-Za-z0-9]/g, "")] ?? s;

export function InfoTable({ title, rows, t }: { title: string; rows: Row[]; t: T }) {
  if (!rows.length) return null;
  return (
    <div className="panel">
      <div className="mb-2 text-sm font-medium text-text-primary">{title}</div>
      <dl className="divide-y divide-border text-sm">
        {rows.map(([k, v], i) => (
          <div key={i} className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 py-1.5">
            <dt className="text-text-secondary">{plabel(t, k)}</dt>
            <dd className="min-w-0 break-all text-end font-medium text-text-primary tabular-nums" dir="auto">
              {v}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Container + per-track + tag tables. */
export function ProbeTables({ p, t }: { p: Probe; t: T }) {
  return (
    <>
      <InfoTable title={t.container} rows={[[t.format, p.container] as Row, ...p.rows]} t={t} />
      {p.tracks.map((tr, i) => (
        <InfoTable key={i} title={`${tr.kind === "video" ? t.videoTrack : tr.kind === "audio" ? t.audioTrack : t.otherTrack} ${p.tracks.length > 1 ? i + 1 : ""}`.trim()} rows={[[t.codec, tr.codec] as Row, ...tr.rows]} t={t} />
      ))}
      <InfoTable title={t.tags} rows={p.tags} t={t} />
    </>
  );
}

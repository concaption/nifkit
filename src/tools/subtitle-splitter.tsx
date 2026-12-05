"use client";
import { useMemo, useState } from "react";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Check, Controls, DownloadButton, ErrorText, Segmented, download, fmt, type ToolProps } from "./kit";
import { SAMPLE_SRT, parseTime, serialize, shortTime, totalDuration, type Cue } from "./_subtitles/core";
import { SubInput, outName, useSubText } from "./_subtitles/ui";

type Mode = "times" | "parts" | "count";

export default function SubtitleSplitter({ t, c }: ToolProps) {
  const sub = useSubText();
  const [mode, setMode] = useState<Mode>("times");
  const [times, setTimes] = useState("00:00:09,000");
  const [parts, setParts] = useState<number | null>(2);
  const [perPart, setPerPart] = useState<number | null>(500);
  const [rebase, setRebase] = useState(true);
  const [busy, setBusy] = useState(false);

  const res = useMemo(() => {
    const p = sub.parsed;
    if (!p || !p.cues.length) return null;
    const cues = p.cues;
    let groups: Cue[][] = [];
    let cuts: number[] = [];
    if (mode === "times") {
      const list = times.split(/[;\n]|,(?=\s*\d+:)|\s+(?=\d+:)/).map((s) => s.trim()).filter(Boolean);
      const ms = list.map(parseTime);
      if (!list.length || ms.some(isNaN)) return { error: t.badTimes };
      cuts = [...new Set(ms)].sort((x, y) => x - y);
    } else if (mode === "parts") {
      const n = Math.max(2, Math.min(50, parts ?? 2));
      const total = totalDuration(cues);
      cuts = Array.from({ length: n - 1 }, (_, i) => Math.round((total * (i + 1)) / n));
    }
    if (mode === "count") {
      const k = Math.max(1, perPart ?? 1);
      for (let i = 0; i < cues.length; i += k) groups.push(cues.slice(i, i + k));
    } else {
      // A cue belongs to the part its start time falls in.
      groups = Array.from({ length: cuts.length + 1 }, () => []);
      for (const q of cues) {
        let g = 0;
        while (g < cuts.length && q.start >= cuts[g]) g++;
        groups[g].push(q);
      }
    }
    const out = groups
      .map((g, i) => {
        const base = mode === "count" ? g[0]?.start ?? 0 : i === 0 ? 0 : cuts[i - 1];
        const shift = rebase && i > 0 ? base : 0;
        const moved = g.map((q) => ({ ...q, start: q.start - shift, end: q.end - shift }));
        return { text: serialize(moved, p.format, { header: p.header, blocks: p.blocks }), count: g.length, from: g[0]?.start ?? 0, to: g[g.length - 1]?.end ?? 0, shift };
      })
      .filter((g) => g.count);
    return { out, format: p.format };
  }, [sub.parsed, mode, times, parts, perPart, rebase, t]);

  const ok = res && res.out !== undefined ? (res as Required<NonNullable<typeof res>>) : null;
  const name = (i: number) => outName(sub, `-part${i + 1}`, ok?.format ?? "srt");

  const zipAll = async () => {
    if (!ok) return;
    setBusy(true);
    try {
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      ok.out.forEach((p, i) => zip.file(name(i), p.text));
      download(await zip.generateAsync({ type: "blob" }), outName(sub, "-parts", "zip"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          label={t.mode}
          showLabel
          value={mode}
          onChange={setMode}
          options={[
            { value: "times", label: t.modeTimes },
            { value: "parts", label: t.modeParts },
            { value: "count", label: t.modeCount },
          ]}
        />
        {mode === "times" && (
          <div className="w-full max-w-sm">
            <Input label={t.splitAt} value={times} onChange={(e) => setTimes(e.target.value)} dir="ltr" placeholder="00:45:00,000; 01:30:00,000" />
          </div>
        )}
        {mode === "parts" && (
          <div className="w-36">
            <NumberField label={t.parts} value={parts} onChange={setParts} min={2} max={50} step={1} />
          </div>
        )}
        {mode === "count" && (
          <div className="w-40">
            <NumberField label={t.perPart} value={perPart} onChange={setPerPart} min={1} step={1} />
          </div>
        )}
        <Check label={t.rebase} v={rebase} set={setRebase} />
      </Controls>
      <p className="text-xs text-text-tertiary">{mode === "times" ? t.timesHint : t.rebaseHint}</p>
      <SubInput sub={sub} t={t} c={c} sample={SAMPLE_SRT} id="split-in" />
      <ErrorText msg={res?.error ?? (sub.parsed && !sub.parsed.cues.length ? t.noCues : null)} />
      {ok && (
        <div className="panel space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-medium text-text-primary">{fmt(t.partsReady, { n: ok.out.length })}</h2>
            <Button size="sm" variant="primary" className="gap-1.5" isLoading={busy} disabled={ok.out.length < 2} onClick={zipAll}>
              <Download size={15} aria-hidden="true" />
              {c.downloadAll}
            </Button>
          </div>
          <ul className="divide-y divide-border">
            {ok.out.map((p, i) => (
              <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-text-primary" dir="auto">
                    {name(i)}
                  </div>
                  <div className="text-xs tabular-nums text-text-secondary" dir="ltr">
                    {shortTime(p.from)} - {shortTime(p.to)} · {fmt(t.cueCount, { n: p.count })}
                    {p.shift ? ` · ${fmt(t.shiftedBy, { s: shortTime(-p.shift) })}` : ""}
                  </div>
                </div>
                <DownloadButton data={p.text} filename={name(i)} c={c} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

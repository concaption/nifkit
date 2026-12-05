"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Kbd } from "@/components/ui/Kbd";
import { Flag, Pause, Play, RotateCcw } from "@/components/icons";
import { CopyButton, DownloadButton, Panel, fmt, type ToolProps } from "./kit";
import { useTitle, useWakeLock } from "./_utilities-2/hooks";
import { clock } from "./_utilities-2/num";

export default function Stopwatch({ t, c }: ToolProps) {
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [laps, setLaps] = useState<number[]>([]); // cumulative times
  const startAt = useRef(0); // performance.now() minus already elapsed
  const raf = useRef(0);

  useEffect(() => {
    if (!running) return;
    const loop = () => {
      setElapsed(performance.now() - startAt.current);
      raf.current = requestAnimationFrame(loop);
    };
    raf.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf.current);
  }, [running]);

  const toggle = () => {
    if (running) {
      setElapsed(performance.now() - startAt.current);
      setRunning(false);
    } else {
      startAt.current = performance.now() - elapsed;
      setRunning(true);
    }
  };
  const lap = () => running && setLaps((l) => [...l, performance.now() - startAt.current]);
  const reset = () => {
    setRunning(false);
    setElapsed(0);
    setLaps([]);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input,textarea,select,[contenteditable]")) return;
      if (e.code === "Space") (e.preventDefault(), toggle());
      else if (e.key.toLowerCase() === "l") lap();
      else if (e.key.toLowerCase() === "r") reset();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  useWakeLock(running);
  useTitle(running || elapsed ? clock(elapsed) : null);

  const splits = laps.map((x, i) => x - (laps[i - 1] ?? 0));
  const best = splits.length > 1 ? Math.min(...splits) : -1;
  const worst = splits.length > 1 ? Math.max(...splits) : -1;
  const curLap = elapsed - (laps[laps.length - 1] ?? 0);
  const csv = "lap,split,total\n" + splits.map((s, i) => `${i + 1},${clock(s, true)},${clock(laps[i], true)}`).join("\n");

  return (
    <div className="space-y-4">
      <Panel className="flex flex-col items-center gap-6 py-10">
        <p className="font-mono text-6xl font-semibold tabular-nums text-text-primary sm:text-7xl" dir="ltr">
          {clock(elapsed)}
          <span className="text-3xl text-text-tertiary sm:text-4xl">.{String(Math.floor((elapsed % 1000) / 10)).padStart(2, "0")}</span>
        </p>
        <p className="-mt-3 min-h-5 font-mono text-sm text-text-secondary" dir="ltr">
          {laps.length > 0 && `${fmt(t.lapN, { n: laps.length + 1 })} ${clock(curLap, true)}`}
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Button size="lg" variant="primary" className="min-w-32 gap-2" onClick={toggle}>
            {running ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
            {running ? t.pause : elapsed ? t.resume : t.start}
          </Button>
          <Button size="lg" variant="secondary" className="gap-2" disabled={!running} onClick={lap}>
            <Flag size={18} aria-hidden="true" />
            {t.lap}
          </Button>
          <Button size="lg" variant="ghost" className="gap-2" disabled={!elapsed} onClick={reset}>
            <RotateCcw size={18} aria-hidden="true" />
            {t.reset}
          </Button>
        </div>
        <p className="hidden flex-wrap items-center justify-center gap-3 text-xs text-text-tertiary sm:flex">
          <span>
            <Kbd>Space</Kbd> {t.startStop}
          </span>
          <span>
            <Kbd>L</Kbd> {t.lap}
          </span>
          <span>
            <Kbd>R</Kbd> {t.reset}
          </span>
        </p>
      </Panel>
      {laps.length > 0 && (
        <Panel>
          <div className="mb-2 flex flex-wrap items-center justify-end gap-2">
            <DownloadButton data={csv} filename="laps.csv" type="text/csv" c={c} label="CSV" />
            <CopyButton text={csv.replace(/,/g, "\t")} c={c} />
          </div>
          <div className="max-h-96 overflow-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-text-secondary">
                  <th className="py-1.5 text-start font-medium">{t.lap}</th>
                  <th className="py-1.5 text-end font-medium">{t.split}</th>
                  <th className="py-1.5 text-end font-medium">{t.total}</th>
                </tr>
              </thead>
              <tbody className="font-mono tabular-nums">
                {splits
                  .map((s, i) => (
                    <tr key={i} className="border-t border-border">
                      <td className="py-1.5">{i + 1}</td>
                      <td className={`py-1.5 text-end ${s === best ? "text-semantic-success" : s === worst ? "text-semantic-error" : ""}`} dir="ltr">
                        {clock(s, true)}
                      </td>
                      <td className="py-1.5 text-end text-text-secondary" dir="ltr">
                        {clock(laps[i], true)}
                      </td>
                    </tr>
                  ))
                  .reverse()}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  );
}

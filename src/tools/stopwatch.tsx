"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Kbd } from "@/components/ui/Kbd";
import { Flag, Pause, Play, RotateCcw } from "@/components/icons";
import { CopyButton, DataTable, DownloadButton, Panel, fmt, type ToolProps } from "./kit";
import { useTitle, useWakeLock } from "./_utilities-2/hooks";
import { clock } from "./_utilities-2/num";

export default function Stopwatch({ t, c }: ToolProps) {
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [laps, setLaps] = useState<number[]>([]); // cumulative times
  const startAt = useRef(0); // performance.now() minus already elapsed
  const raf = useRef(0);
  const restored = useRef(false);

  // Keep the stopwatch across reloads and closed tabs: a running one keeps counting from its wall-clock start.
  const KEY = "nifkit:stopwatch";
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) || "null");
      if (v && typeof v.elapsed === "number" && Array.isArray(v.laps)) {
        const laps = v.laps.filter((x: unknown) => typeof x === "number").slice(0, 1000);
        setLaps(laps);
        if (v.running && typeof v.wallStart === "number" && v.wallStart <= Date.now()) {
          startAt.current = performance.now() - (Date.now() - v.wallStart);
          setElapsed(Date.now() - v.wallStart);
          setRunning(true);
        } else setElapsed(Math.max(0, v.elapsed));
      }
    } catch {
      /* storage blocked or corrupt */
    }
    restored.current = true;
  }, []);
  useEffect(() => {
    if (!restored.current) return;
    try {
      if (!running && !elapsed && !laps.length) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, JSON.stringify({ running, laps, elapsed: running ? 0 : elapsed, wallStart: running ? Date.now() - (performance.now() - startAt.current) : null }));
    } catch {
      /* storage blocked */
    }
    // elapsed only matters while paused; saving it every frame while running is not needed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, laps, running ? 0 : elapsed]);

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
      if (e.ctrlKey || e.metaKey || e.altKey) return;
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
        <p className="text-center text-xs text-text-tertiary">{t.persistNote ?? "Keeps running if you reload or close this tab."}</p>
      </Panel>
      {laps.length > 0 && (
        <DataTable
          caption={t.lap}
          actions={
            <>
              <DownloadButton data={csv} filename="laps.csv" type="text/csv" c={c} label="CSV" />
              <CopyButton text={csv.replace(/,/g, "\t")} c={c} />
            </>
          }
          columns={[
            { header: t.lap, numeric: true, align: "start", render: (r: { s: number; i: number }) => r.i + 1 },
            { header: t.split, mono: true, align: "end", render: (r: { s: number; i: number }) => <span className={r.s === best ? "text-semantic-success" : r.s === worst ? "text-semantic-error" : undefined}>{clock(r.s, true)}</span> },
            { header: t.total, mono: true, align: "end", className: "text-text-secondary", render: (r: { s: number; i: number }) => clock(laps[r.i], true) },
          ]}
          rows={splits.map((s, i) => ({ s, i })).reverse()}
          rowKey={(r) => r.i}
        />
      )}
    </div>
  );
}

"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Coins, RotateCcw } from "@/components/icons";
import { Controls, CopyButton, Field, MoreOptions, Panel, Segmented, Stat, Stats, fmt, useUrlState, type ToolProps } from "./kit";
import { randInt } from "./_random/rng";

type Face = "h" | "t";
type Style = "gold" | "silver" | "copper";

const METALS: Record<Style, { a: string; b: string; ink: string; edge: string }> = {
  gold: { a: "#fde68a", b: "#d97706", ink: "#78350f", edge: "#b45309" },
  silver: { a: "#f4f4f5", b: "#a1a1aa", ink: "#3f3f46", edge: "#71717a" },
  copper: { a: "#fdba74", b: "#c2410c", ink: "#7c2d12", edge: "#9a3412" },
};

function CoinFace({ label, side, metal }: { label: string; side: Face; metal: (typeof METALS)[Style] }) {
  return (
    <div
      className="absolute inset-0 grid place-items-center rounded-full"
      style={{
        backfaceVisibility: "hidden",
        WebkitBackfaceVisibility: "hidden",
        transform: side === "t" ? "rotateY(180deg)" : undefined,
        background: `radial-gradient(circle at 35% 30%, ${metal.a}, ${metal.b})`,
        boxShadow: `inset 0 0 0 4px ${metal.edge}, inset 0 0 0 8px ${metal.a}, inset 0 0 0 9px ${metal.edge}`,
        color: metal.ink,
      }}
    >
      <span className="max-w-[78%] truncate px-1 text-center text-sm font-bold uppercase tracking-wide sm:text-base" dir="auto">
        {label}
      </span>
    </div>
  );
}

export default function CoinFlip({ t, c }: ToolProps) {
  const [count, setCount] = useState<number | null>(1);
  const [style, setStyle] = useState<Style>("gold");
  const [headsLabel, setHeadsLabel] = useState("");
  const [tailsLabel, setTailsLabel] = useState("");
  const [faces, setFaces] = useState<Face[]>(["h"]);
  // Cumulative rotation per coin, so every flip spins forward.
  const [rot, setRot] = useState<number[]>([0]);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<Face[]>([]);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  // ?h=Pizza&t=Tacos&n=3 opens a shareable decision coin.
  useUrlState({
    h: { value: headsLabel.trim(), set: setHeadsLabel, default: "", maxLen: 24 },
    t: { value: tailsLabel.trim(), set: setTailsLabel, default: "", maxLen: 24 },
    n: {
      value: count,
      set: setCount,
      default: 1,
      parse: (raw) => {
        const qn = Number(raw);
        return Number.isInteger(qn) && qn >= 1 && qn <= 50 ? qn : null;
      },
    },
  });

  const H = headsLabel.trim() || t.heads;
  const T = tailsLabel.trim() || t.tails;
  const n = Math.max(1, Math.min(50, count ?? 1));
  const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const dur = reduce ? 0 : 1100;

  const flip = () => {
    if (busy) return;
    const res: Face[] = Array.from({ length: n }, () => (randInt(2) === 0 ? "h" : "t"));
    setBusy(true);
    setRot((prev) =>
      res.map((f, i) => {
        const cur = prev[i] ?? 0;
        // At least 5 full turns, landing on the right face.
        const base = Math.ceil(cur / 360) * 360 + 1800 + randInt(3) * 360;
        return base + (f === "t" ? 180 : 0);
      }),
    );
    setFaces(res);
    timer.current = window.setTimeout(() => {
      setBusy(false);
      setHistory((h) => [...h, ...res].slice(-1000));
    }, dur);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, button, [role=radio], [contenteditable=true]")) return;
      if (e.code === "Space") {
        e.preventDefault();
        flip();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const heads = history.filter((f) => f === "h").length;
  const tails = history.length - heads;
  let longest = 0,
    run = 0,
    runFace: Face | null = null,
    cur = 0;
  history.forEach((f, i) => {
    run = i > 0 && history[i - 1] === f ? run + 1 : 1;
    longest = Math.max(longest, run);
  });
  if (history.length) {
    runFace = history[history.length - 1];
    for (let i = history.length - 1; i >= 0 && history[i] === runFace; i--) cur++;
  }
  const pct = (x: number) => (history.length ? `${((100 * x) / history.length).toFixed(1)}%` : undefined);
  const metal = METALS[style];
  const size = n === 1 ? "h-40 w-40 sm:h-48 sm:w-48" : n <= 4 ? "h-28 w-28" : n <= 12 ? "h-20 w-20" : "h-16 w-16";
  const lastHeads = faces.filter((f) => f === "h").length;

  return (
    <div className="space-y-4">

      <Panel className="space-y-5">
        <div className="flex flex-wrap justify-center gap-4 py-4" style={{ perspective: 900 }}>
          {Array.from({ length: n }, (_, i) => (
            <div
              key={i}
              onClick={flip}
              className={`relative cursor-pointer ${size}`}
              style={{
                transformStyle: "preserve-3d",
                transform: `rotateY(${rot[i] ?? 0}deg)`,
                transition: busy ? `transform ${dur}ms cubic-bezier(0.2, 0.7, 0.25, 1)` : "none",
              }}
              role="img"
              aria-label={busy ? t.flipping : (faces[i] ?? "h") === "h" ? H : T}
            >
              <CoinFace label={H} side="h" metal={metal} />
              <CoinFace label={T} side="t" metal={metal} />
            </div>
          ))}
        </div>
        <div className="text-center" aria-live="polite">
          {busy ? (
            <p className="text-lg text-text-tertiary">{t.flipping}</p>
          ) : history.length ? (
            <p className="text-2xl font-semibold text-text-primary" dir="auto">
              {n === 1 ? (faces[0] === "h" ? H : T) : fmt(t.multiResult, { h: lastHeads, t: faces.length - lastHeads, H, T })}
            </p>
          ) : (
            <p className="text-sm text-text-tertiary">{t.empty}</p>
          )}
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <Button variant="primary" size="lg" className="gap-2" onClick={flip} disabled={busy}>
            <Coins size={18} aria-hidden="true" />
            {n === 1 ? t.flip : fmt(t.flipN, { n })}
          </Button>
          <Button variant="ghost" size="lg" className="gap-2" onClick={() => setHistory([])} disabled={!history.length || busy}>
            <RotateCcw size={16} aria-hidden="true" />
            {t.reset}
          </Button>
        </div>
        {history.length > 0 && <p className="text-center text-xs text-text-tertiary">{t.spaceHint}</p>}
      </Panel>

      <Controls>
        <div className="w-32">
          <NumberField label={t.coins} value={count} onChange={setCount} min={1} max={50} />
        </div>
        <Field label={t.metal}>
          <Segmented size="field"
            value={style}
            onChange={setStyle}
            label={t.metal}
            options={[
              { value: "gold", label: t.gold },
              { value: "silver", label: t.silver },
              { value: "copper", label: t.copper },
            ]}
          />
        </Field>
        <MoreOptions c={c} className="w-full">
          <div className="grid w-full gap-3 sm:grid-cols-2">
            <Input label={t.headsLabel} value={headsLabel} onChange={(e) => setHeadsLabel(e.target.value)} placeholder={t.heads} maxLength={24} dir="auto" />
            <Input label={t.tailsLabel} value={tailsLabel} onChange={(e) => setTailsLabel(e.target.value)} placeholder={t.tails} maxLength={24} dir="auto" />
          </div>
        </MoreOptions>
      </Controls>

      <Stats>
        <Stat label={H} value={heads} hint={pct(heads)} />
        <Stat label={T} value={tails} hint={pct(tails)} />
        <Stat label={t.total} value={history.length} />
        <Stat label={t.longest} value={longest} hint={runFace ? fmt(t.current, { n: cur, face: runFace === "h" ? H : T }) : undefined} />
      </Stats>

      {history.length > 0 && (
        <Panel className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-text-primary">{fmt(t.history, { n: Math.min(200, history.length) })}</p>
            <CopyButton text={history.map((f) => (f === "h" ? H : T)).join("\n")} c={c} />
          </div>
          <div className="flex flex-wrap gap-1" dir="ltr">
            {history.slice(-200).map((f, i) => (
              <span
                key={i}
                title={f === "h" ? H : T}
                className={`grid h-6 w-6 place-items-center rounded-full text-[11px] font-semibold ${f === "h" ? "bg-brand-primary-light text-brand-primary" : "bg-surface-section text-text-secondary"}`}
              >
                {(f === "h" ? H : T).slice(0, 1).toUpperCase()}
              </span>
            ))}
          </div>
        </Panel>
      )}
      <p className="text-xs text-text-tertiary">{t.fair}</p>
    </div>
  );
}

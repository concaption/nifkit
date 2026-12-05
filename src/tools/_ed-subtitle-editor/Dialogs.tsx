"use client";
// Timing dialogs: shift, two-point stretch, frame-rate conversion, fix common issues. Plus the time input.
import { useEffect, useState } from "react";
import { Minus, Plus } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, Segmented, fmt } from "../kit";
import { Dialog } from "../_ed-code-editor/shell";
import { formatTime, parseTime, type FixOpts } from "./formats";

type T = Record<string, string>;
export type Scope = "all" | "selected" | "after";

/** "00:00:01.000" text field that commits a time in ms on Enter or blur; invalid input snaps back. */
export function TimeInput({ value, onChange, label, nudge, t, id }: { value: number; onChange: (ms: number) => void; label: string; nudge?: boolean; t: T; id?: string }) {
  const [text, setText] = useState(formatTime(value));
  useEffect(() => setText(formatTime(value)), [value]);
  const commit = () => {
    const ms = parseTime(text);
    if (isNaN(ms)) setText(formatTime(value));
    else if (ms !== value) onChange(ms);
    else setText(formatTime(value));
  };
  return (
    <div className="min-w-0">
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <div className="flex items-center gap-1">
        {nudge && (
          <IconButton size="sm" variant="secondary" label={t.minus100} onClick={() => onChange(Math.max(0, value - 100))}>
            <Minus aria-hidden="true" />
          </IconButton>
        )}
        <input
          id={id}
          className="field h-9 min-w-0 flex-1 px-2 font-mono text-[13px] tabular-nums"
          dir="ltr"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            if (e.key === "Escape") setText(formatTime(value));
          }}
          spellCheck={false}
        />
        {nudge && (
          <IconButton size="sm" variant="secondary" label={t.plus100} onClick={() => onChange(value + 100)}>
            <Plus aria-hidden="true" />
          </IconButton>
        )}
      </div>
    </div>
  );
}

function ScopePick({ value, onChange, t, hasSel }: { value: Scope; onChange: (s: Scope) => void; t: T; hasSel: boolean }) {
  const options = [{ value: "all" as Scope, label: t.scopeAll }, ...(hasSel ? [{ value: "selected" as Scope, label: t.scopeSelected }, { value: "after" as Scope, label: t.scopeAfter }] : [])];
  return <Segmented label={t.applyTo} showLabel value={value} options={options} onChange={onChange} />;
}

const footer = (t: T, onClose: () => void, onApply: () => void, disabled = false) => (
  <>
    <Button variant="ghost" size="sm" onClick={onClose}>
      {t.cancel}
    </Button>
    <Button variant="primary" size="sm" data-primary="" onClick={onApply} disabled={disabled}>
      {t.apply}
    </Button>
  </>
);

export function ShiftDialog({ open, onClose, onApply, t, hasSel }: { open: boolean; onClose: () => void; onApply: (ms: number, scope: Scope) => void; t: T; hasSel: boolean }) {
  const [ms, setMs] = useState<number | null>(500);
  const [dir, setDir] = useState<"later" | "earlier">("later");
  const [scope, setScope] = useState<Scope>("all");
  useEffect(() => {
    if (open) setScope(hasSel ? "selected" : "all");
  }, [open, hasSel]);
  return (
    <Dialog open={open} onClose={onClose} title={t.shiftTitle} closeLabel={t.dismiss} footer={footer(t, onClose, () => onApply((dir === "later" ? 1 : -1) * (ms ?? 0), scope), !ms)}>
      <div className="space-y-4">
        <NumberField label={t.shiftBy} value={ms} onChange={setMs} min={0} max={36000000} step={100} suffix="ms" />
        <Segmented
          label={t.direction}
          showLabel
          value={dir}
          options={[
            { value: "later", label: t.later },
            { value: "earlier", label: t.earlier },
          ]}
          onChange={setDir}
        />
        <ScopePick value={scope} onChange={setScope} t={t} hasSel={hasSel} />
        <p className="text-xs text-text-tertiary">{t.shiftHint}</p>
      </div>
    </Dialog>
  );
}

export function StretchDialog({
  open,
  onClose,
  onApply,
  t,
  a1,
  a2,
  playhead,
}: {
  open: boolean;
  onClose: () => void;
  onApply: (a1: number, b1: number, a2: number, b2: number) => void;
  t: T;
  a1: number;
  a2: number;
  playhead: number;
}) {
  const [v, setV] = useState({ a1, b1: a1, a2, b2: a2 });
  useEffect(() => {
    if (open) setV({ a1, b1: a1, a2, b2: a2 });
  }, [open, a1, a2]);
  const bad = v.a1 === v.a2;
  return (
    <Dialog open={open} onClose={onClose} title={t.stretchTitle} closeLabel={t.dismiss} wide footer={footer(t, onClose, () => onApply(v.a1, v.b1, v.a2, v.b2), bad)}>
      <p className="mb-4 text-sm text-text-secondary">{t.stretchHint}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <fieldset className="space-y-2 rounded-xl border border-border p-3">
          <legend className="px-1 text-xs font-semibold text-text-secondary">{t.point1}</legend>
          <TimeInput t={t} label={t.nowAt} value={v.a1} onChange={(ms) => setV({ ...v, a1: ms })} />
          <TimeInput t={t} label={t.shouldBe} value={v.b1} onChange={(ms) => setV({ ...v, b1: ms })} />
          <Button size="sm" variant="ghost" onClick={() => setV({ ...v, b1: playhead })}>
            {t.usePlayhead}
          </Button>
        </fieldset>
        <fieldset className="space-y-2 rounded-xl border border-border p-3">
          <legend className="px-1 text-xs font-semibold text-text-secondary">{t.point2}</legend>
          <TimeInput t={t} label={t.nowAt} value={v.a2} onChange={(ms) => setV({ ...v, a2: ms })} />
          <TimeInput t={t} label={t.shouldBe} value={v.b2} onChange={(ms) => setV({ ...v, b2: ms })} />
          <Button size="sm" variant="ghost" onClick={() => setV({ ...v, b2: playhead })}>
            {t.usePlayhead}
          </Button>
        </fieldset>
      </div>
      {bad && <p className="mt-2 text-xs text-semantic-error">{t.stretchSame}</p>}
    </Dialog>
  );
}

const FPS = ["23.976", "24", "25", "29.97", "30"];
export function FpsDialog({ open, onClose, onApply, t, hasSel }: { open: boolean; onClose: () => void; onApply: (from: number, to: number, scope: Scope) => void; t: T; hasSel: boolean }) {
  const [from, setFrom] = useState("23.976");
  const [to, setTo] = useState("25");
  const [scope, setScope] = useState<Scope>("all");
  const opts = FPS.map((f) => ({ value: f, label: `${f} fps` }));
  return (
    <Dialog open={open} onClose={onClose} title={t.fpsTitle} closeLabel={t.dismiss} footer={footer(t, onClose, () => onApply(+from, +to, scope), from === to)}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Select label={t.fpsFrom} size="sm" value={from} options={opts} onChange={setFrom} />
          <Select label={t.fpsTo} size="sm" value={to} options={opts} onChange={setTo} />
        </div>
        <ScopePick value={scope} onChange={setScope} t={t} hasSel={hasSel} />
        <p className="text-xs text-text-tertiary">{fmt(t.fpsHint, { pct: ((+from / +to - 1) * 100).toFixed(2) })}</p>
      </div>
    </Dialog>
  );
}

export function FixDialog({ open, onClose, onApply, t }: { open: boolean; onClose: () => void; onApply: (o: FixOpts) => void; t: T }) {
  const [o, setO] = useState<FixOpts>({ overlaps: true, gapMs: 80, tooShort: true, minMs: 700, empty: true, spaces: true });
  const set = (p: Partial<FixOpts>) => setO((x) => ({ ...x, ...p }));
  return (
    <Dialog open={open} onClose={onClose} title={t.fixTitle} closeLabel={t.dismiss} footer={footer(t, onClose, () => onApply(o), !(o.overlaps || o.tooShort || o.empty || o.spaces))}>
      <div className="space-y-2">
        <Check label={t.fixOverlaps} v={o.overlaps} set={(b) => set({ overlaps: b })} />
        {o.overlaps && (
          <div className="ps-7">
            <NumberField label={t.minGap} value={o.gapMs} onChange={(v) => set({ gapMs: v ?? 0 })} min={0} max={2000} step={10} suffix="ms" className="w-40" />
          </div>
        )}
        <Check label={t.fixShort} v={o.tooShort} set={(b) => set({ tooShort: b })} />
        {o.tooShort && (
          <div className="ps-7">
            <NumberField label={t.minDuration} value={o.minMs} onChange={(v) => set({ minMs: v ?? 0 })} min={100} max={10000} step={100} suffix="ms" className="w-40" />
          </div>
        )}
        <Check label={t.fixEmpty} v={o.empty} set={(b) => set({ empty: b })} />
        <Check label={t.fixSpaces} v={o.spaces} set={(b) => set({ spaces: b })} />
      </div>
    </Dialog>
  );
}

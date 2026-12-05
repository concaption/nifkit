"use client";
// Pick pages by clicking thumbnails or typing ranges; both stay in sync.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { fmt } from "../kit";
import { formatRanges, tryRanges } from "./core";
import { PageGrid, type GridItem } from "./pages";

export function PagePicker({
  total,
  thumbs,
  selected,
  onChange,
  t,
  label,
  dimSelected,
  rotation,
  actions,
  badge,
  extra,
}: {
  total: number;
  thumbs: string[];
  selected: Set<number>;
  onChange: (s: Set<number>) => void;
  t: Record<string, string>;
  label?: string;
  dimSelected?: boolean;
  rotation?: (i: number) => number;
  actions?: (item: GridItem, i: number) => ReactNode;
  badge?: (i: number) => ReactNode;
  extra?: ReactNode;
}) {
  const [text, setText] = useState(formatRanges([...selected]));
  const [bad, setBad] = useState(false);
  const anchor = useRef<number | null>(null);
  const editing = useRef(false);
  useEffect(() => {
    if (!editing.current) setText(formatRanges([...selected]));
  }, [selected]);
  const type = (v: string) => {
    setText(v);
    const r = tryRanges(v, total, false);
    setBad(r === null);
    if (r) {
      editing.current = true;
      onChange(new Set(r));
      setTimeout(() => (editing.current = false), 0);
    }
  };
  const toggle = (i: number, shift: boolean) => {
    const n = new Set(selected);
    if (shift && anchor.current !== null) for (let k = Math.min(anchor.current, i); k <= Math.max(anchor.current, i); k++) n.add(k);
    else if (n.has(i)) n.delete(i);
    else n.add(i);
    anchor.current = i;
    onChange(n);
  };
  return (
    <div className="space-y-3">
      <div className="panel flex flex-wrap items-start gap-x-3 gap-y-2">
        <div className="flex flex-wrap items-center gap-1">
          <Button size="sm" variant="secondary" onClick={() => onChange(new Set(Array.from({ length: total }, (_, i) => i)))}>
            {t.selectAll}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => onChange(new Set(Array.from({ length: total }, (_, i) => i).filter((i) => i % 2 === 0)))}>
            {t.odd}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => onChange(new Set(Array.from({ length: total }, (_, i) => i).filter((i) => i % 2 === 1)))}>
            {t.even}
          </Button>
          <Button size="sm" variant="ghost" disabled={!selected.size} onClick={() => onChange(new Set())}>
            {t.selectNone}
          </Button>
        </div>
        <div className="w-44">
          <Input aria-label={label ?? t.pagesLabel} title={label ?? t.pagesLabel} placeholder="1-3, 5, 8-" dir="ltr" className="h-9 py-1.5 font-mono text-sm" value={text} onChange={(e) => type(e.target.value)} error={bad ? t.badRange : undefined} />
        </div>
        <span className="self-center text-xs text-text-tertiary tabular-nums" aria-live="polite">
          {fmt(t.selectedCount, { n: selected.size, total })}
        </span>
        {extra && <div className="ms-auto flex flex-wrap gap-2">{extra}</div>}
      </div>
      <PageGrid
        size={total > 24 ? "sm" : "md"}
        items={Array.from({ length: total }, (_, i) => ({ key: String(i), thumb: thumbs[i], label: fmt(t.page, { n: i + 1 }), dim: dimSelected && selected.has(i), rotation: rotation?.(i), badge: badge?.(i) }))}
        selected={new Set([...selected].map(String))}
        onToggle={(k, shift) => toggle(+k, shift)}
        selectLabel={(it) => String(it.label)}
        actions={actions}
      />
    </div>
  );
}

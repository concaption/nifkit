"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { CopyButton, PaneHeader, copyText, fmt, type ToolProps } from "./kit";
import { CHAR_CATS } from "./_converters-2/chars";
import { KV } from "./_converters-2/ui";
import { safeGet, safeSet } from "./_converters-2/num";

const RECENT_KEY = "nifkit:special-chars:recent";
const hex = (cp: number) => cp.toString(16).toUpperCase().padStart(4, "0");
// Invisible or space characters get a visible stand-in on their button.
const shown = (cp: number) => (cp === 0xa0 || (cp >= 0x2000 && cp <= 0x200b) || cp === 0x202f || cp === 0xad ? "⎵" : String.fromCodePoint(cp));

export default function SpecialCharacterPicker({ t, c }: ToolProps) {
  const [cat, setCat] = useState("all");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<[number, string] | null>(null);
  const [buf, setBuf] = useState("");
  const [recent, setRecent] = useState<number[]>([]);
  const [flash, setFlash] = useState<number | null>(null);

  useEffect(() => {
    try {
      const r = JSON.parse(safeGet(RECENT_KEY) ?? "[]");
      if (Array.isArray(r)) setRecent(r.filter((x) => typeof x === "number").slice(0, 24));
    } catch {
      /* ignore */
    }
  }, []);

  const names = useMemo(() => new Map(CHAR_CATS.flatMap(([, items]) => items)), []);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const src = cat === "all" ? CHAR_CATS.flatMap(([, items]) => items) : (CHAR_CATS.find(([k]) => k === cat)?.[1] ?? []);
    const seen = new Set<number>();
    const uniq = src.filter(([cp]) => (seen.has(cp) ? false : (seen.add(cp), true)));
    if (!s) return uniq;
    const hexQ = s.replace(/^(u\+|0x|\\u|&#x)/, "").replace(/;$/, "");
    const words = s.split(/\s+/);
    return uniq.filter(([cp, name]) => String.fromCodePoint(cp) === q.trim() || hex(cp).toLowerCase() === hexQ || words.every((w) => name.includes(w)));
  }, [cat, q]);

  const pick = (cp: number) => {
    const ch = String.fromCodePoint(cp);
    copyText(ch);
    setPicked([cp, names.get(cp) ?? ""]);
    setBuf((b) => b + ch);
    setFlash(cp);
    setTimeout(() => setFlash((f) => (f === cp ? null : f)), 900);
    setRecent((r) => {
      const n = [cp, ...r.filter((x) => x !== cp)].slice(0, 24);
      safeSet(RECENT_KEY, JSON.stringify(n));
      return n;
    });
  };

  const cell = (cp: number, name: string) => (
    <button
      key={cp}
      type="button"
      onClick={() => pick(cp)}
      title={`${name} (U+${hex(cp)})`}
      aria-label={`${name}, U+${hex(cp)}`}
      className={cn(
        "relative grid h-12 place-items-center rounded-xl border bg-surface-card text-[22px] leading-none text-text-primary shadow-xs transition-colors hover:border-brand-primary hover:bg-brand-primary-light/30 focus-visible:shadow-focus focus-visible:outline-none",
        flash === cp ? "border-brand-primary bg-brand-primary-light" : "border-border",
      )}
    >
      <span dir="ltr">{shown(cp)}</span>
      {flash === cp && <span className="absolute inset-x-0 bottom-0.5 text-center text-[9px] font-medium text-brand-primary">{c.copied}</span>}
    </button>
  );

  const ch = picked ? String.fromCodePoint(picked[0]) : "";
  const utf8 = picked ? [...new TextEncoder().encode(ch)].map((b) => b.toString(16).toUpperCase().padStart(2, "0")).join(" ") : "";
  const js = picked ? (picked[0] > 0xffff ? `\\u{${hex(picked[0])}}` : `\\u${hex(picked[0])}`) : "";

  return (
    <div className="space-y-4">
      <div className="panel grid items-end gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <span className="label">{t.search}</span>
          <SearchInput value={q} onChange={setQ} placeholder={t.searchPh} ariaLabel={t.search} />
        </div>
        <Select
          className="py-2.5 text-sm"
          label={t.category}
          value={cat}
          onChange={setCat}
          options={[{ value: "all", label: t.all }, ...CHAR_CATS.map(([k, items]) => ({ value: k, label: `${t["c_" + k] ?? k} (${items.length})` }))]}
        />
      </div>

      {recent.length > 0 && !q && (
        <div>
          <h2 className="mb-2 text-sm font-medium text-text-primary">{t.recent}</h2>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(3rem,1fr))] gap-1.5">
            {recent.map((cp) => (
              cell(cp, names.get(cp) ?? `U+${hex(cp)}`)
            ))}
          </div>
        </div>
      )}

      <div>
        <h2 className="mb-2 text-sm font-medium text-text-primary" aria-live="polite">
          {fmt(t.count, { n: list.length })}
        </h2>
        {list.length ? (
          <div className="grid max-h-[460px] grid-cols-[repeat(auto-fill,minmax(3rem,1fr))] gap-1.5 overflow-y-auto pe-1">
            {list.map(([cp, name]) => (
              cell(cp, name)
            ))}
          </div>
        ) : (
          <p className="text-sm text-text-tertiary">{t.none}</p>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={t.collected} htmlFor="scp-buf">
            <Button size="sm" variant="ghost" disabled={!buf} onClick={() => setBuf("")}>
              {c.clear}
            </Button>
            <CopyButton text={buf} c={c} />
          </PaneHeader>
          <textarea id="scp-buf" className="field min-h-28 text-lg" value={buf} onChange={(e) => setBuf(e.target.value)} dir="auto" placeholder={t.collectedPh} />
        </div>
        <div className="min-w-0">
          <PaneHeader label={t.details} />
          {picked ? (
            <div className="space-y-3">
              <div className="flex items-center gap-4">
                <div className="grid h-20 w-20 shrink-0 place-items-center rounded-2xl border border-border bg-surface-section text-[44px] text-text-primary" dir="ltr">
                  {shown(picked[0])}
                </div>
                <div className="min-w-0 text-sm capitalize text-text-primary">{picked[1]}</div>
              </div>
              <KV
                rows={[
                  [t.codePoint, `U+${hex(picked[0])}`],
                  ["HTML", `&#x${hex(picked[0])};`],
                  ["CSS", `\\${hex(picked[0])}`],
                  ["JavaScript", js],
                  ["UTF-8", utf8],
                ]}
              />
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-text-tertiary">{t.detailsHint}</p>
          )}
        </div>
      </div>
    </div>
  );
}

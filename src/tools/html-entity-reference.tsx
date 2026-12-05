"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { Spinner } from "@/components/ui/Spinner";
import { Check, Controls, copyText, fmt, type ToolProps } from "./kit";

type Ent = { names: string[]; cps: number[]; cat: string; uname: string; h4: boolean; ch: string };
type Kind = "named" | "dec" | "hex" | "char" | "css" | "js";
const CATS = ["all", "ascii", "punct", "currency", "letters", "greek", "cyrillic", "math", "arrows", "symbols"] as const;
const PAGE = 150;

const hex = (n: number) => n.toString(16).toUpperCase();
function forms(e: Ent): Record<Kind, string> {
  return {
    named: `&${e.names[0]};`,
    dec: e.cps.map((n) => `&#${n};`).join(""),
    hex: e.cps.map((n) => `&#x${hex(n)};`).join(""),
    char: e.ch,
    css: e.cps.map((n) => `\\${hex(n)} `).join("").trimEnd(),
    js: e.cps.map((n) => (n > 0xffff ? `\\u{${hex(n)}}` : `\\u${hex(n).padStart(4, "0")}`)).join(""),
  };
}

export default function HtmlEntityReference({ t, c }: ToolProps) {
  const [data, setData] = useState<Ent[] | null>(null);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string>("all");
  const [h4, setH4] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [copied, setCopied] = useState("");

  useEffect(() => {
    let live = true;
    import("./_design-2/entities-data").then(({ ENTITY_DATA }) => {
      if (!live) return;
      setData(
        ENTITY_DATA.split("\n").map((line) => {
          const [n, cp, ct, un, old] = line.split("|");
          const cps = cp.split("+").map((x) => parseInt(x, 16));
          return { names: n.split(" "), cps, cat: ct, uname: un, h4: old === "1", ch: String.fromCodePoint(...cps) };
        }),
      );
    });
    return () => {
      live = false;
    };
  }, []);

  const rows = useMemo(() => {
    if (!data) return [];
    const s = q.trim().replace(/^&|;$/g, "").toLowerCase();
    const num = /^(?:u\+|0x|#x|x)([0-9a-f]+)$/i.exec(s) ?? null;
    const dec = /^#?(\d+)$/.exec(s);
    return data.filter((e) => {
      if (cat !== "all" && e.cat !== cat) return false;
      if (h4 && !e.h4) return false;
      if (!s) return true;
      if (num) return e.cps[0] === parseInt(num[1], 16);
      if (dec && e.cps[0] === +dec[1]) return true;
      if (q.trim() === e.ch) return true;
      return e.names.some((n) => n.toLowerCase().includes(s)) || e.uname.toLowerCase().includes(s);
    });
  }, [data, q, cat, h4]);

  useEffect(() => setLimit(PAGE), [q, cat, h4]);

  const copy = async (v: string) => {
    await copyText(v);
    setCopied(v);
    setTimeout(() => setCopied((x) => (x === v ? "" : x)), 1200);
  };
  const Chip = ({ v, label }: { v: string; label?: string }) => (
    <button
      type="button"
      onClick={() => copy(v)}
      title={fmt(t.copyThis, { v })}
      aria-label={fmt(t.copyThis, { v: label ?? v })}
      className="max-w-full truncate rounded-md border border-border bg-surface-section px-1.5 py-0.5 font-mono text-[12px] text-text-primary hover:border-brand-primary/50 hover:text-brand-primary focus-visible:shadow-focus focus-visible:outline-none"
    >
      {copied === v ? c.copied : v}
    </button>
  );

  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-full sm:w-72">
          <span className="label">{t.search}</span>
          <SearchInput value={q} onChange={setQ} placeholder={t.searchPh} ariaLabel={t.search} debounceMs={120} />
        </div>
        <div className="w-full sm:w-52">
          <Select label={t.category} value={cat} onChange={setCat} options={CATS.map((k) => ({ value: k, label: t[`cat_${k}`] }))} />
        </div>
        <Check label={t.html4} v={h4} set={setH4} />
      </Controls>
      {!data ? (
        <div className="flex justify-center py-10">
          <Spinner label={c.processing} />
        </div>
      ) : (
        <>
          <p className="text-sm text-text-secondary" aria-live="polite">
            {fmt(t.count, { n: rows.length })}
          </p>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {rows.slice(0, limit).map((e) => {
              const f = forms(e);
              const visible = e.cps[0] > 32 && e.cps[0] !== 0x7f && !(e.cps[0] >= 0x2000 && e.cps[0] <= 0x200f) && e.cps[0] !== 0xa0 && e.cps[0] !== 0xad;
              return (
                <div key={f.hex} className="flex min-w-0 gap-3 rounded-xl border border-border bg-surface-card p-3 shadow-xs">
                  <button
                    type="button"
                    onClick={() => copy(e.ch)}
                    aria-label={fmt(t.copyThis, { v: e.uname || f.hex })}
                    title={t.copyChar}
                    className="grid h-14 w-14 shrink-0 place-items-center rounded-lg bg-surface-section text-2xl text-text-primary hover:bg-brand-primary-light focus-visible:shadow-focus focus-visible:outline-none"
                  >
                    {copied === e.ch ? <span className="text-[11px]">{c.copied}</span> : visible ? e.ch : <span className="font-mono text-[11px] text-text-tertiary">{`U+${hex(e.cps[0])}`}</span>}
                  </button>
                  <div className="min-w-0 flex-1 space-y-1.5" dir="ltr">
                    <p className="truncate text-[13px] font-medium text-text-primary" title={e.uname}>
                      {e.uname || "-"}
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {e.names.slice(0, 3).map((n) => (
                        <Chip key={n} v={`&${n};`} />
                      ))}
                      {e.names.length > 3 && <span className="text-[12px] text-text-tertiary">+{e.names.length - 3}</span>}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      <Chip v={f.dec} />
                      <Chip v={f.hex} />
                      <Chip v={f.css} label={`CSS ${f.css}`} />
                      <Chip v={f.js} label={`JS ${f.js}`} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {rows.length > limit && (
            <div className="flex justify-center">
              <Button variant="secondary" onClick={() => setLimit(limit + PAGE * 2)}>
                {fmt(t.showMore, { n: rows.length - limit })}
              </Button>
            </div>
          )}
          {rows.length === 0 && <p className="py-6 text-center text-sm text-text-tertiary">{t.none}</p>}
          <p className="text-xs text-text-tertiary">{t.legend}</p>
        </>
      )}
    </div>
  );
}

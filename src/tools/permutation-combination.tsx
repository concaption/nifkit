"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { CopyButton, DownloadButton, ErrorText, PaneHeader, fmt, type ToolProps } from "./kit";
import { Num, Steps } from "./_converters-2/ui";

const LIMIT_N = 10000n;
function fallingFactorial(n: bigint, r: bigint) {
  let x = 1n;
  for (let i = 0n; i < r; i++) x *= n - i;
  return x;
}
function choose(n: bigint, r: bigint) {
  if (r < 0n || r > n) return 0n;
  if (r > n - r) r = n - r;
  let x = 1n;
  for (let i = 1n; i <= r; i++) x = (x * (n - r + i)) / i;
  return x;
}
/** Short display of a big integer: grouped when short, else "1.234 × 10^56 (57 digits)". */
function big(x: bigint) {
  const s = x.toString();
  if (s.length <= 24) return s.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${s[0]}.${s.slice(1, 7)} × 10^${s.length - 1}`;
}

type Kind = "perm" | "comb" | "permRep" | "combRep";

function* gen(items: string[], r: number, kind: Kind): Generator<string[]> {
  const n = items.length;
  if (kind === "comb") {
    const idx = Array.from({ length: r }, (_, i) => i);
    while (true) {
      yield idx.map((i) => items[i]);
      let i = r - 1;
      while (i >= 0 && idx[i] === n - r + i) i--;
      if (i < 0) return;
      idx[i]++;
      for (let j = i + 1; j < r; j++) idx[j] = idx[j - 1] + 1;
    }
  } else if (kind === "combRep") {
    const idx = Array(r).fill(0);
    while (true) {
      yield idx.map((i) => items[i]);
      let i = r - 1;
      while (i >= 0 && idx[i] === n - 1) i--;
      if (i < 0) return;
      idx[i]++;
      for (let j = i + 1; j < r; j++) idx[j] = idx[i];
    }
  } else if (kind === "permRep") {
    const idx = Array(r).fill(0);
    while (true) {
      yield idx.map((i) => items[i]);
      let i = r - 1;
      while (i >= 0 && idx[i] === n - 1) idx[i--] = 0;
      if (i < 0) return;
      idx[i]++;
    }
  } else {
    const used = Array(n).fill(false);
    const cur: string[] = [];
    function* rec(): Generator<string[]> {
      if (cur.length === r) {
        yield cur.slice();
        return;
      }
      for (let i = 0; i < n; i++) {
        if (used[i]) continue;
        used[i] = true;
        cur.push(items[i]);
        yield* rec();
        cur.pop();
        used[i] = false;
      }
    }
    yield* rec();
  }
}

export default function PermutationCombination({ t, c }: ToolProps) {
  const [n, setN] = useState("5");
  const [r, setR] = useState("3");
  const [items, setItems] = useState("A, B, C, D, E");
  const [kind, setKind] = useState<Kind>("comb");
  const [maxList, setMaxList] = useState("1000");
  const N = /^\d+$/.test(n.trim()) ? BigInt(n.trim()) : null;
  const Rr = /^\d+$/.test(r.trim()) ? BigInt(r.trim()) : null;
  let err: string | null = null;
  if (N == null || Rr == null) err = n.trim() && r.trim() ? t.badInt : null;
  else if (N > LIMIT_N || Rr > LIMIT_N) err = t.tooBig;
  const ok = !err && N != null && Rr != null;
  const res = ok
    ? {
        perm: Rr! <= N! ? fallingFactorial(N!, Rr!) : 0n,
        comb: choose(N!, Rr!),
        permRep: N! ** Rr!,
        combRep: N! + Rr! === 0n ? 1n : choose(N! + Rr! - 1n, Rr!),
      }
    : null;
  const cards: { k: Kind; title: string; formula: string; sub: string; order: string }[] = ok
    ? [
        { k: "perm", title: t.perm, formula: "nPr = n! / (n − r)!", sub: `${N}P${Rr} = ${N}! / ${N! - Rr! >= 0n ? N! - Rr! : "?"}!`, order: t.orderYesRepNo },
        { k: "comb", title: t.comb, formula: "nCr = n! / (r!·(n − r)!)", sub: `${N}C${Rr} = ${N}! / (${Rr}!·${N! - Rr! >= 0n ? N! - Rr! : "?"}!)`, order: t.orderNoRepNo },
        { k: "permRep", title: t.permRep, formula: "nʳ", sub: `${N}^${Rr}`, order: t.orderYesRepYes },
        { k: "combRep", title: t.combRep, formula: "(n + r − 1)! / (r!·(n − 1)!)", sub: `C(${N! + Rr! - 1n >= 0n ? N! + Rr! - 1n : 0}, ${Rr})`, order: t.orderNoRepYes },
      ]
    : [];

  // Listing
  const list = useMemo(() => {
    const it = items
      .split(/[,\n]/)
      .map((s) => s.trim())
      .filter(Boolean);
    const rr = Number(r);
    const max = Math.min(100000, Math.max(1, Number(maxList) || 1000));
    if (!it.length || !Number.isInteger(rr) || rr < 0) return { rows: [] as string[][], items: it, more: false, bad: false };
    if ((kind === "perm" || kind === "comb") && rr > it.length) return { rows: [], items: it, more: false, bad: true };
    if (rr === 0) return { rows: [[]], items: it, more: false, bad: false };
    const rows: string[][] = [];
    let more = false;
    for (const x of gen(it, rr, kind)) {
      if (rows.length >= max) {
        more = true;
        break;
      }
      rows.push(x);
    }
    return { rows, items: it, more, bad: false };
  }, [items, r, kind, maxList]);
  const text = list.rows.map((x) => x.join(" ")).join("\n");

  return (
    <div className="space-y-4">
      <div className="panel grid gap-4 sm:grid-cols-2">
        <Num label={t.n} value={n} onChange={setN} hint={t.nHint} />
        <Num label={t.r} value={r} onChange={setR} hint={t.rHint} />
      </div>
      <ErrorText msg={err} />
      {res && (
        <div className="grid gap-3 sm:grid-cols-2">
          {cards.map((cd) => (
            <button
              key={cd.k}
              type="button"
              onClick={() => setKind(cd.k)}
              aria-pressed={kind === cd.k}
              className={cn(
                "panel min-w-0 text-start transition-colors hover:border-border-hover focus-visible:shadow-focus focus-visible:outline-none",
                kind === cd.k && "border-brand-primary",
              )}
            >
              <div className="text-sm font-medium text-text-primary">{cd.title}</div>
              <div className="text-xs text-text-tertiary">{cd.order}</div>
              <div className="mt-2 break-all font-mono text-[22px] font-semibold tabular-nums text-text-primary" dir="ltr">
                {big(res[cd.k])}
              </div>
              <div className="mt-1 font-mono text-xs text-text-secondary" dir="ltr">
                {cd.formula} · {cd.sub}
              </div>
              {res[cd.k].toString().length > 24 && <div className="mt-1 text-xs text-text-tertiary">{fmt(t.digits, { n: res[cd.k].toString().length })}</div>}
            </button>
          ))}
        </div>
      )}
      {res && (
        <div className="flex flex-wrap gap-2">
          <CopyButton text={res[kind].toString()} c={c} size="md" />
        </div>
      )}
      {res && (
        <Steps
          title={t.which}
          steps={[
            { label: t.perm, math: t.perEx },
            { label: t.comb, math: t.combEx },
            { label: t.permRep, math: t.permRepEx },
            { label: t.combRep, math: t.combRepEx },
          ]}
        />
      )}
      <div className="panel space-y-4">
        <h2 className="text-sm font-medium text-text-primary">{t.listTitle}</h2>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <div className="min-w-0">
            <label className="label" htmlFor="pc-items">
              {t.items}
            </label>
            <textarea id="pc-items" className="field min-h-20" value={items} onChange={(e) => setItems(e.target.value)} dir="auto" spellCheck={false} />
            <p className="mt-1 text-xs text-text-tertiary">{fmt(t.itemsHint, { n: list.items.length })}</p>
          </div>
          <Select
            className="py-2.5 text-sm"
            label={t.type}
            value={kind}
            onChange={(v) => setKind(v as Kind)}
            options={[
              { value: "perm", label: t.perm },
              { value: "comb", label: t.comb },
              { value: "permRep", label: t.permRep },
              { value: "combRep", label: t.combRep },
            ]}
          />
          <Num label={t.maxList} value={maxList} onChange={setMaxList} />
        </div>
        {list.bad ? (
          <ErrorText msg={t.rTooBigList} />
        ) : (
          <div>
            <PaneHeader label={fmt(list.more ? t.listedMore : t.listed, { n: list.rows.length.toLocaleString() })}>
              <DownloadButton data={text} filename="arrangements.txt" c={c} />
              <CopyButton text={text} c={c} />
            </PaneHeader>
            <textarea readOnly className="code-field min-h-48 bg-surface-section" value={text} dir="auto" aria-label={t.listTitle} />
          </div>
        )}
      </div>
    </div>
  );
}

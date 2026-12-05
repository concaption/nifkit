"use client";
import { useEffect, useState } from "react";
import { Shuffle } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Check, CopyButton, DownloadButton, ErrorText, Panel, type ToolProps } from "./kit";
import { parseNum } from "./_utilities/num";
import { Num } from "./_utilities/ui";

/** Unbiased secure integer in [0, n) for n up to 2^53. */
function rbelow(n: number) {
  if (n <= 0x100000000) {
    const lim = Math.floor(0x100000000 / n) * n;
    const a = new Uint32Array(1);
    do crypto.getRandomValues(a);
    while (a[0] >= lim);
    return a[0] % n;
  }
  // 53-bit path: rejection sample over 2^53.
  const a = new Uint32Array(2);
  const max = 2 ** 53;
  const lim = Math.floor(max / n) * n;
  let v: number;
  do {
    crypto.getRandomValues(a);
    v = (a[0] & 0x1fffff) * 0x100000000 + a[1];
  } while (v >= lim);
  return v % n;
}

export default function RandomNumber({ t, c }: ToolProps) {
  const [min, setMin] = useState("1");
  const [max, setMax] = useState("100");
  const [count, setCount] = useState("1");
  const [dec, setDec] = useState("0");
  const [unique, setUnique] = useState(false);
  const [sorted, setSorted] = useState(false);
  const [sep, setSep] = useState(", ");
  const [out, setOut] = useState<string[]>([]);
  const [err, setErr] = useState("");

  const gen = () => {
    setErr("");
    const lo0 = parseNum(min),
      hi0 = parseNum(max);
    if (!Number.isFinite(lo0) || !Number.isFinite(hi0)) return setErr(t.invalid);
    const d = +dec;
    const scale = 10 ** d;
    const lo = Math.ceil(Math.min(lo0, hi0) * scale),
      hi = Math.floor(Math.max(lo0, hi0) * scale);
    const size = hi - lo + 1;
    const kn = Math.floor(parseNum(count));
    if (!(kn >= 1)) return setErr(t.invalid);
    const k = Math.min(10000, kn);
    if (size < 1) return setErr(t.invalid);
    if (size > 2 ** 53) return setErr(t.rangeTooBig);
    if (unique && k > size) return setErr(t.notEnough);
    const res: number[] = [];
    const seen = new Set<number>();
    let guard = 0;
    while (res.length < k && guard++ < k * 50 + 1000) {
      const v = lo + rbelow(size);
      if (unique) {
        if (seen.has(v)) continue;
        seen.add(v);
      }
      res.push(v);
    }
    // Dense unique draws: finish with a partial shuffle of what's left.
    if (unique && res.length < k) {
      const rest: number[] = [];
      for (let v = lo; v <= hi; v++) if (!seen.has(v)) rest.push(v);
      for (let i = rest.length - 1; i > 0 && res.length < k; i--) {
        const j = rbelow(i + 1);
        [rest[i], rest[j]] = [rest[j], rest[i]];
      }
      while (res.length < k) res.push(rest.pop()!);
    }
    if (sorted) res.sort((x, y) => x - y);
    setOut(res.map((v) => (v / scale).toFixed(d)));
  };

  // A first number on arrival, so the result area is never empty.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(gen, []);

  const text = out.join(sep === "\\n" ? "\n" : sep);
  return (
    <div className="space-y-4">
      <form
        className="panel space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          gen();
        }}
      >
        <div className="flex flex-wrap items-end gap-4">
          <Num label={t.min} value={min} onChange={setMin} className="w-28 sm:w-32" />
          <Num label={t.max} value={max} onChange={setMax} className="w-28 sm:w-32" />
          <Num label={t.count} value={count} onChange={setCount} className="w-24 sm:w-32" />
          <Button type="submit" className="gap-1.5">
            <Shuffle size={16} aria-hidden="true" />
            {c.generate}
          </Button>
        </div>
        <div className="flex flex-wrap items-end gap-4 border-t border-border pt-4">
          <Select
            className="py-2.5 text-sm"
            label={t.decimals}
            value={dec}
            onChange={setDec}
            containerClassName="w-28"
            options={[0, 1, 2, 3, 4, 5, 6].map((n) => ({ value: String(n), label: String(n) }))}
          />
          <Select
            className="py-2.5 text-sm"
            label={t.separator}
            value={sep}
            onChange={setSep}
            containerClassName="w-40"
            options={[
              { value: ", ", label: t.sepComma },
              { value: " ", label: t.sepSpace },
              { value: "\\n", label: t.sepLine },
            ]}
          />
          <Check label={t.unique} v={unique} set={setUnique} />
          <Check label={t.sorted} v={sorted} set={setSorted} />
        </div>
      </form>
      <ErrorText msg={err} />
      {out.length > 0 && (
        <Panel className="min-h-36">
          <div
            aria-live="polite"
            dir="ltr"
            className={
              out.length === 1
                ? "break-words text-center font-mono text-[56px] font-semibold leading-[72px] tabular-nums text-text-primary"
                : "max-h-96 overflow-auto whitespace-pre-wrap break-words font-mono text-[15px] leading-7 tabular-nums text-text-primary"
            }
          >
            {text}
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <DownloadButton data={text} filename="random-numbers.txt" c={c} />
            <CopyButton text={text} c={c} />
          </div>
        </Panel>
      )}
    </div>
  );
}

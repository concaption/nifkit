"use client";
import { Fragment, memo,useDeferredValue, useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CopyButton, DataTable, ErrorText, Field, Output, PaneHeader, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { parseBig } from "./_utilities/int";
import { factorize, isDeterministic, isPrime, nextPrime, prevPrime, primesBetween } from "./_utilities/prime";
import { MAX_LIST, checkEntry, parseNumbers, type Checked, type Entry, type Reading } from "./_utilities/prime-list";
import { Wide } from "./_utilities/ui";

const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const sup = (n: number) => (n === 1 ? "" : String(n).replace(/\d/g, (d) => SUP[+d]));

const START = "1000000007";
const EXAMPLES = ["97", "91", "1,000,003"];
const EXAMPLE_LIST = "2, 51, 91, 97, 1,000,003, 1,000,000,007";
/** Table rows shown at first, and added by each "Show more". */
const PAGE = 200;

type Factors = ReturnType<typeof factorize>;

/** A sentence with the number kept left-to-right, so "-7" also reads correctly in Arabic and Urdu. */
function Sentence({ text, n }: { text: string; n: string }) {
  const [before, after = ""] = text.split("{n}");
  return (
    <>
      {before}
      <bdi dir="ltr">{n}</bdi>
      {after}
    </>
  );
}

/** A number that wraps only between its digit groups when it does not fit on one line. */
function Grouped({ n }: { n: bigint }) {
  const text = n.toLocaleString();
  const groups = text.match(/\P{Nd}*\p{Nd}+\P{Nd}*/gu) ?? [text];
  return groups.map((g, i) => (
    <Fragment key={i}>
      {i > 0 && <wbr />}
      {g}
    </Fragment>
  ));
}

/** All factors of n. Small ones are there at once; a hard remainder is searched in a worker (`busy` meanwhile). */
function useFactors(n: bigint, prime: boolean): { fac: Factors; busy: boolean } {
  const quick = useMemo<Factors>(() => (n < 2n ? { f: [], rest: null } : prime ? { f: [[n, 1]], rest: null } : factorize(n, 0)), [n, prime]);
  const [full, setFull] = useState<{ n: bigint; fac: Factors } | null>(null);
  const hard = quick.rest !== null;
  useEffect(() => {
    if (!hard) return;
    let worker: Worker | null = null;
    // Wait for a pause in typing before starting the search.
    const id = setTimeout(() => {
      worker = new Worker(new URL("./_utilities/prime.worker.ts", import.meta.url));
      worker.onmessage = (e: MessageEvent<Factors>) => setFull({ n, fac: e.data });
      worker.onerror = () => setFull({ n, fac: quick });
      worker.postMessage({ n, budget: 4000 });
    }, 150);
    return () => {
      clearTimeout(id);
      worker?.terminate();
    };
  }, [n, hard, quick]);
  if (!hard) return { fac: quick, busy: false };
  return full?.n === n ? { fac: full.fac, busy: false } : { fac: quick, busy: true };
}

const OneNumber = memo(function OneNumber({ n, t }: { n: bigint; t: ToolProps["t"] }) {
  const r = useMemo(() => ({ prime: isPrime(n), next: nextPrime(n), prev: prevPrime(n) }), [n]);
  const { fac, busy } = useFactors(n, r.prime);
  const sure = isDeterministic(n);
  const text = n.toLocaleString();
  const divisors = n === 0n ? "∞" : fac.rest ? "?" : fac.f.reduce((s, [, e]) => s * BigInt(e + 1), 1n).toLocaleString();

  let why: string;
  if (n < 0n) why = t.whyNegative;
  else if (n === 0n) why = t.whyZero;
  else if (n === 1n) why = t.whyOne;
  else if (r.prime && !sure) why = t.probableHint;
  else if (r.prime) why = n > 10n && n < 1_000_000_000_000n ? fmt(t.whyPrime, { r: Math.floor(Math.sqrt(Number(n))).toLocaleString() }) : t.whyPrimeShort;
  else if (fac.f.length) why = fmt(t.whyComposite, { p: fac.f[0][0].toLocaleString() });
  else why = busy ? t.whyNoFactorYet : t.whyNoFactor;

  return (
    <>
      <Panel id="prime-answer" aria-live="polite" className={r.prime ? "border-semantic-success/40 bg-semantic-success-muted" : undefined}>
        <p dir="auto" className="text-[24px] font-semibold leading-8 tracking-tight tabular-nums text-text-primary [overflow-wrap:anywhere] sm:text-[32px] sm:leading-10">
          <Sentence text={r.prime ? (sure ? t.yesPrime : t.probablyPrime) : t.noPrime} n={text} />
        </p>
        <p dir="auto" className="mt-1 text-sm text-text-secondary [overflow-wrap:anywhere]">
          {why}
        </p>
        {!r.prime && fac.f.length > 0 && (
          <div className="mt-2 text-lg tabular-nums text-text-primary [overflow-wrap:anywhere]">
            <bdi dir="ltr">
              {text} = {fac.f.map(([p, e]) => `${p.toLocaleString()}${sup(e)}`).join(" × ")}
              {fac.rest ? ` × ${fac.rest.toLocaleString()}` : ""}
            </bdi>
          </div>
        )}
        {busy && <p className="mt-1 text-xs text-text-tertiary">{t.factoring}</p>}
        {!busy && fac.rest && fac.f.length > 0 && <p className="mt-1 text-xs text-semantic-warning">{t.partial}</p>}
      </Panel>
      {n >= 0n && (
        <Stats>
          <Wide>
            <Stat label={t.prevPrime} value={<span dir="ltr">{r.prev?.toLocaleString() ?? "-"}</span>} />
          </Wide>
          <Wide>
            <Stat label={t.nextPrime} value={<span dir="ltr">{r.next.toLocaleString()}</span>} />
          </Wide>
          <Stat label={t.divisors} value={divisors} />
          <Stat label={t.digits} value={n.toString().length} />
          <Stat label={t.parity} value={n % 2n === 0n ? t.even : t.odd} />
        </Stats>
      )}
    </>
  );
});

/** Checks the list in short slices, so the page keeps responding however long it is. */
function useChecked(items: Entry[]) {
  const [res, setRes] = useState<{ items: Entry[]; rows: Checked[] }>({ items, rows: [] });
  useEffect(() => {
    const rows: Checked[] = [];
    // Total time for the slow search for large factors; past it, only small factors are tried.
    let spare = 2000;
    let shown = -Infinity;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = () => {
      const start = performance.now();
      let now = start;
      while (rows.length < items.length && now - start < 12) {
        rows.push(checkEntry(items[rows.length], spare > 0 ? 15 : 0));
        const t = performance.now();
        spare -= t - now;
        now = t;
      }
      const done = rows.length === items.length;
      if (done || now - shown > 250) {
        shown = now;
        setRes({ items, rows: rows.slice() });
      }
      if (!done) timer = setTimeout(run, 0);
    };
    run();
    return () => clearTimeout(timer);
  }, [items]);
  return res.items === items ? res.rows : [];
}

const NumberList = memo(function NumberList({ items, cut, t, c }: { items: Entry[]; cut: boolean } & ToolProps) {
  const rows = useChecked(items);
  const [limit, setLimit] = useState(PAGE);
  const done = rows.length === items.length;
  const primes = useMemo(() => rows.filter((r) => r.status === "prime" || r.status === "probable"), [rows]);
  const skipped = rows.filter((r) => r.status === "skip").length;
  const more = Math.min(PAGE, rows.length - limit);
  const skipText = { decimal: t.rowDecimal, long: t.rowLong, bad: t.rowBad, ok: "" };
  return (
    <div className="space-y-3">
      <Panel id="prime-answer" aria-live="polite" className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[24px] font-semibold leading-8 tracking-tight tabular-nums text-text-primary sm:text-[32px] sm:leading-10">
            {done ? fmt(t.listFound, { p: primes.length.toLocaleString(), n: (rows.length - skipped).toLocaleString() }) : fmt(t.checking, { n: rows.length.toLocaleString(), total: items.length.toLocaleString() })}
          </p>
          {done && skipped > 0 && <p className="mt-1 text-sm text-text-secondary">{fmt(t.skipped, { n: skipped.toLocaleString() })}</p>}
          {cut && <p className="mt-1 text-sm text-semantic-warning">{fmt(t.listCut, { n: MAX_LIST.toLocaleString() })}</p>}
        </div>
        <CopyButton text={done ? primes.map((r) => r.n!.toString()).join("\n") : ""} c={c} size="md" variant="primary" label={t.copyPrimes} />
      </Panel>
      <DataTable
        caption={t.numbers}
        dense
        rows={rows.slice(0, limit)}
        columns={[
          {
            header: t.colNumber,
            wrap: true,
            // Phones: room for 1,000,000,007 on one line. Wider screens: most of the table.
            className: "min-w-[8.25rem] sm:w-3/5",
            render: (r: Checked) => (
              <bdi dir={r.n === null ? "auto" : "ltr"} className="tabular-nums">
                {r.n !== null ? <Grouped n={r.n} /> : r.text.length > 70 ? `${r.text.slice(0, 70)}...` : r.text}
              </bdi>
            ),
          },
          {
            header: t.colResult,
            render: (r: Checked) =>
              r.status === "skip" ? (
                <span className="text-text-tertiary">{skipText[r.kind]}</span>
              ) : (
                <Badge variant={r.status === "no" ? "default" : "success"}>{r.status === "no" ? t.composite : r.status === "prime" ? t.prime : t.probablePrime}</Badge>
              ),
          },
          {
            header: t.colFactor,
            align: "end",
            wrap: true,
            className: "max-sm:whitespace-normal",
            render: (r: Checked) =>
              r.factor !== null ? (
                <bdi dir="ltr" className="tabular-nums">
                  <Grouped n={r.factor} />
                </bdi>
              ) : (
                <span className="text-text-tertiary">{r.status === "no" && r.n! > 1n ? t.notFound : "-"}</span>
              ),
          },
        ]}
      />
      {more > 0 && (
        <Button type="button" variant="secondary" size="sm" onClick={() => setLimit(limit + PAGE)}>
          {fmt(t.showMore, { n: more.toLocaleString() })}
        </Button>
      )}
      {primes.some((r) => r.status === "probable") && <p className="text-xs text-text-tertiary">{t.probableHint}</p>}
    </div>
  );
});

export default function PrimeChecker({ t, c }: ToolProps) {
  const [v, setV] = useState(START);
  const [reading, setReading] = useState<Reading | null>(null);
  const [from, setFrom] = useState("1");
  const [to, setTo] = useState("100");
  const [list, setList] = useState<number[] | null>(() => primesBetween(1, 100));
  const [rangeErr, setRangeErr] = useState("");
  // The text box updates first and the results follow, so editing a list of thousands of numbers does not lag.
  const text = useDeferredValue(v);
  const { items, unclear, cut } = useMemo(() => parseNumbers(text, reading), [text, reading]);
  const only = items.length === 1 ? items[0] : null;

  const change = (s: string) => {
    setV(s);
    // A new input starts with the likelier reading again.
    if (!s.trim()) setReading(null);
  };
  const example = (s: string) => {
    setV(s);
    setReading(null);
  };

  const listPrimes = () => {
    setRangeErr("");
    const a = Number(parseBig(from)),
      b = Number(parseBig(to));
    if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || a > b) return setRangeErr(t.rangeInvalid);
    if (b - a > 1_000_000 || b > 1e12) return setRangeErr(t.rangeTooBig);
    setList(primesBetween(a, b));
  };

  return (
    <div className="space-y-4">
      <Panel>
        <PaneHeader label={t.numbers} htmlFor="prime-in">
          <Button type="button" size="sm" variant="ghost" disabled={!v} onClick={() => change("")}>
            {c.clear}
          </Button>
        </PaneHeader>
        <textarea
          id="prime-in"
          className="field max-h-60 min-h-12 resize-y text-lg tabular-nums [field-sizing:content]"
          dir="ltr"
          rows={1}
          // Phone number pads have no space, comma, new line or minus, which a list needs.
          inputMode="text"
          autoComplete="off"
          spellCheck={false}
          aria-describedby="prime-hint"
          value={v}
          onChange={(e) => change(e.target.value)}
          // The first click selects the starting example, so typing replaces it.
          onFocus={(e) => {
            if (v !== START) return;
            const el = e.currentTarget;
            requestAnimationFrame(() => el.select());
          }}
        />
        <p id="prime-hint" className="mt-1 text-xs text-text-tertiary">
          {t.numbersHint}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-text-tertiary">{t.examples}</span>
          {EXAMPLES.map((x) => (
            <Button key={x} type="button" size="sm" variant="secondary" onClick={() => example(x)}>
              <span dir="ltr">{x}</span>
            </Button>
          ))}
          <Button type="button" size="sm" variant="secondary" onClick={() => example(EXAMPLE_LIST)}>
            {t.exampleList}
          </Button>
        </div>
        {unclear && (
          <div id="prime-reading" className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border pt-3">
            <span className="min-w-0 text-sm text-text-secondary [overflow-wrap:anywhere]">
              <Sentence text={t.unclear} n={unclear.text.length > 40 ? `${unclear.text.slice(0, 40)}...` : unclear.text} />
            </span>
            <Segmented<Reading>
              size="sm"
              label={t.readAs}
              value={unclear.as}
              onChange={setReading}
              options={[
                { value: "one", label: t.readOne },
                { value: "many", label: t.readMany },
              ]}
            />
          </div>
        )}
      </Panel>
      {!only && !items.length && <p className="text-sm text-text-tertiary">{t.empty}</p>}
      {only && only.n === null && <ErrorText variant="panel" msg={only.kind === "long" ? t.tooBig : only.kind === "decimal" ? t.whyDecimal : t.notInteger} />}
      {only && only.n !== null && <OneNumber n={only.n} t={t} />}
      {items.length > 1 && <NumberList items={items} cut={cut} t={t} c={c} />}
      <Panel className="space-y-3">
        <div className="text-sm font-medium text-text-primary">{t.listTitle}</div>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            listPrimes();
          }}
        >
          <Field label={t.from} htmlFor="prime-from">
            <input id="prime-from" className="field w-32 tabular-nums sm:w-36" dir="ltr" inputMode="numeric" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label={t.to} htmlFor="prime-to">
            <input id="prime-to" className="field w-32 tabular-nums sm:w-36" dir="ltr" inputMode="numeric" value={to} onChange={(e) => setTo(e.target.value)} />
          </Field>
          <Button type="submit" variant="secondary">
            {t.list}
          </Button>
        </form>
        <ErrorText msg={rangeErr} />
        {list && <Output label={fmt(t.found, { n: list.length.toLocaleString() })} value={list.join(", ")} c={c} filename="primes.txt" rows={5} />}
      </Panel>
    </div>
  );
}

"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Segmented, fmt, type ToolProps } from "./kit";
import { BrowseTable, HitCard, QueryBox } from "./_debug/CodeUi";
import { decode, hex8, HRESULT, NTSTATUS, WIN32, winHits, type WinHit } from "./_debug/winerr";

function Fields({ v, t }: { v: number; t: Record<string, string> }) {
  const d = decode(v);
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-[12px] sm:grid-cols-4">
      <div>
        <dt className="text-text-tertiary">{t.decimal}</dt>
        <dd dir="ltr" className="font-mono text-text-primary">
          {v} / {v | 0}
        </dd>
      </div>
      <div>
        <dt className="text-text-tertiary">{t.severity}</dt>
        <dd className="text-text-primary">{d.severity ? t.failure : t.success}</dd>
      </div>
      <div>
        <dt className="text-text-tertiary">{t.facility}</dt>
        <dd dir="ltr" className="font-mono text-text-primary">
          {d.facility} {d.facilityName ?? ""}
        </dd>
      </div>
      <div>
        <dt className="text-text-tertiary">{t.code}</dt>
        <dd dir="ltr" className="font-mono text-text-primary">
          {d.code} (0x{d.code.toString(16).toUpperCase()})
        </dd>
      </div>
    </dl>
  );
}

export default function WindowsErrorCodes({ t, c }: ToolProps) {
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<"win32" | "hresult" | "ntstatus">("win32");
  const dq = useDeferredValue(q);
  const hits = useMemo(() => winHits(dq), [dq]);
  const rows = useMemo(() => {
    const src = tab === "win32" ? WIN32 : tab === "hresult" ? HRESULT : NTSTATUS;
    return src.map((x) => [tab === "win32" ? String(x[0]) : hex8(x[0]), x[1], x[2]]);
  }, [tab]);
  const toHit = (h: WinHit) => ({
    family: h.family,
    code: h.family === "Win32" ? `${h.value} (${hex8(h.value)})` : hex8(h.value),
    name: h.name,
    meaning: h.derived === "unknown" ? t.unknown : h.meaning,
    hint: h.derived === "win32" ? t.fromWin32 : h.derived === "nt" ? t.fromNt : undefined,
    variant: h.derived === "unknown" ? ("warning" as const) : ("info" as const),
    extra: h.value > 0xffff ? <Fields v={h.value} t={t} /> : undefined,
  });
  return (
    <div className="space-y-4">
      <QueryBox id="win-q" label={t.query} value={q} onChange={setQ} placeholder={t.placeholder} examples={["0x80070005", "-2147024891", "5", "0xC0000005", "E_INVALIDARG"]} onExample={t.examples} c={c} />
      {dq.trim() && !hits.length && <p className="text-sm text-text-secondary">{t.noMatch}</p>}
      {hits.length > 0 && (
        <div className="space-y-3">
          <p className="text-sm text-text-secondary">{fmt(t.found, { n: hits.length })}</p>
          {hits.map((h, i) => (
            <HitCard key={i} h={toHit(h)} c={c} />
          ))}
        </div>
      )}
      <h2 className="text-base font-semibold text-text-primary">{t.all}</h2>
      <Segmented label={t.all} value={tab} onChange={setTab} options={[{ value: "win32", label: "Win32" }, { value: "hresult", label: "HRESULT" }, { value: "ntstatus", label: "NTSTATUS" }]} />
      <BrowseTable rows={rows} cols={[t.colCode, t.colName, t.colMeaning]} filterLabel={t.filter} empty={t.noMatch} />
    </div>
  );
}

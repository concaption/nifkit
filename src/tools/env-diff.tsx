"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Check, Controls, Output, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { TwoPanes } from "./_text-2/TwoPanes";

type Entry = { value: string; line: number };
type Parsed = { map: Map<string, Entry>; dupes: string[]; bad: number[] };

function parseEnv(s: string): Parsed {
  const map = new Map<string, Entry>();
  const dupes: string[] = [];
  const bad: number[] = [];
  const lines = s.split(/\r\n|\r|\n/);
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*[=:]\s?(.*)$/.exec(line);
    if (!m) {
      bad.push(i + 1);
      continue;
    }
    let v = m[2];
    const q = v[0];
    if (q === '"' || q === "'" || q === "`") {
      // value may span lines until the closing quote
      let body = v.slice(1);
      let end = body.indexOf(q);
      let j = i;
      while (end < 0 && j + 1 < lines.length) {
        j++;
        body += "\n" + lines[j];
        end = body.indexOf(q);
      }
      i = j;
      v = end >= 0 ? body.slice(0, end) : body;
      if (q === '"') v = v.replace(/\\n/g, "\n").replace(/\\"/g, '"');
    } else v = v.replace(/\s+#.*$/, "").trim();
    if (map.has(m[1])) dupes.push(m[1]);
    map.set(m[1], { value: v, line: i + 1 });
  }
  return { map, dupes, bad };
}

const A = `# .env.example
DATABASE_URL=postgres://localhost:5432/app
REDIS_URL=redis://localhost:6379
API_KEY=
LOG_LEVEL=info
FEATURE_SEARCH=true
SMTP_HOST=smtp.example.com`;
const B = `# .env (production)
DATABASE_URL="postgres://db.internal:5432/app"
API_KEY=sk_live_51H8...redacted
LOG_LEVEL=warn
FEATURE_SEARCH=true
SENTRY_DSN=https://abc@o1.ingest.sentry.io/1
export PORT=8080`;

type Row = { key: string; k: "onlyA" | "onlyB" | "chg" | "same" | "emptyB"; a?: string; b?: string };

export default function EnvDiff({ t, c }: ToolProps) {
  const [a, setA] = useState(A);
  const [b, setB] = useState(B);
  const [mask, setMask] = useState(true);
  const [ignoreValues, setIgnoreValues] = useState(false);
  const [show, setShow] = useState<"diff" | "all">("diff");
  const da = useDeferredValue(a),
    db = useDeferredValue(b);
  const res = useMemo(() => {
    const pa = parseEnv(da),
      pb = parseEnv(db);
    const rows: Row[] = [];
    const keys = [...new Set([...pa.map.keys(), ...pb.map.keys()])];
    for (const key of keys) {
      const x = pa.map.get(key),
        y = pb.map.get(key);
      if (x && !y) rows.push({ key, k: "onlyA", a: x.value });
      else if (!x && y) rows.push({ key, k: "onlyB", b: y.value });
      else if (x && y) {
        if (!y.value && x.value) rows.push({ key, k: "emptyB", a: x.value, b: y.value });
        else rows.push({ key, k: ignoreValues || x.value === y.value ? "same" : "chg", a: x.value, b: y.value });
      }
    }
    return { pa, pb, rows };
  }, [da, db, ignoreValues]);
  const cnt = { onlyA: 0, onlyB: 0, chg: 0, same: 0, emptyB: 0 };
  for (const r of res.rows) cnt[r.k]++;
  const m = (v?: string) => (v === undefined ? "" : !mask ? v : v === "" ? t.empty : v.length <= 4 ? "•".repeat(v.length) : v.slice(0, 2) + "•".repeat(Math.min(12, v.length - 4)) + v.slice(-2));
  const missingBlock = res.rows
    .filter((r) => r.k === "onlyA")
    .map((r) => `${r.key}=`)
    .join("\n");
  const template = [...res.pa.map.keys(), ...[...res.pb.map.keys()].filter((k) => !res.pa.map.has(k))].map((k) => `${k}=`).join("\n");
  const variant = { onlyA: "error", onlyB: "info", chg: "warning", same: "default", emptyB: "warning" } as const;
  const shown = show === "all" ? res.rows : res.rows.filter((r) => r.k !== "same");
  return (
    <div className="space-y-4">
      <TwoPanes a={a} setA={setA} b={b} setB={setB} labelA={t.fileA} labelB={t.fileB} c={c} openLabel={t.open} swapLabel={t.swap} accept=".env,.example,.local,.txt,.properties,text/*" idPrefix="ed" />
      <Controls>
        <Check label={t.mask} v={mask} set={setMask} />
        <Check label={t.keysOnly} v={ignoreValues} set={setIgnoreValues} />
        <Segmented label={t.show} value={show} onChange={setShow} options={[{ value: "diff", label: t.onlyDiff }, { value: "all", label: t.allKeys }]} />
      </Controls>
      <Stats>
        <Stat label={t.onlyA} value={cnt.onlyA} />
        <Stat label={t.onlyB} value={cnt.onlyB} />
        <Stat label={t.changedValues} value={cnt.chg + cnt.emptyB} />
        <Stat label={t.same} value={cnt.same} />
      </Stats>
      {[...res.pa.dupes.map((k) => fmt(t.dupe, { key: k, file: t.fileA })), ...res.pb.dupes.map((k) => fmt(t.dupe, { key: k, file: t.fileB }))].map((s, i) => (
        <p key={i} className="text-sm text-semantic-warning">{s}</p>
      ))}
      {(res.pa.bad.length > 0 || res.pb.bad.length > 0) && (
        <p className="text-sm text-semantic-warning">{fmt(t.badLines, { a: res.pa.bad.join(", ") || "-", b: res.pb.bad.join(", ") || "-" })}</p>
      )}
      {shown.length === 0 ? (
        <p className="panel text-sm text-semantic-success">{t.allMatch}</p>
      ) : (
        <div className="overflow-auto rounded-2xl border border-border bg-surface-card">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="bg-surface-section text-xs text-text-secondary">
              <tr>
                <th scope="col" className="px-3 py-2 text-start font-medium">{t.key}</th>
                <th scope="col" className="px-3 py-2 text-start font-medium">{t.status}</th>
                <th scope="col" className="px-3 py-2 text-start font-medium">{t.fileA}</th>
                <th scope="col" className="px-3 py-2 text-start font-medium">{t.fileB}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.key} className="border-t border-border align-top">
                  <td className="px-3 py-1.5 font-mono text-[12.5px]" dir="ltr">{r.key}</td>
                  <td className="px-3 py-1.5"><Badge variant={variant[r.k]}>{t["s_" + r.k]}</Badge></td>
                  <td className="px-3 py-1.5 font-mono text-[12.5px] break-all text-text-secondary" dir="ltr">{m(r.a)}</td>
                  <td className="px-3 py-1.5 font-mono text-[12.5px] break-all" dir="ltr">{m(r.b)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Output value={missingBlock} c={c} label={t.missingBlock} filename=".env.missing" rows={6} />
        <Output value={template} c={c} label={t.template} filename=".env.example" rows={6} />
      </div>
    </div>
  );
}

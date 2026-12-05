"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { SearchInput } from "@/components/ui/SearchInput";
import { Check as CheckIcon, RefreshCw, X } from "@/components/icons";
import { CopyButton, DownloadButton, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { CATS, TESTS } from "./_frontend/features";

type Res = Record<string, boolean | null>;

async function runAll(): Promise<Res> {
  const out: Res = {};
  await Promise.all(
    TESTS.map(async (f) => {
      try {
        out[f.id] = !!(await f.test());
      } catch {
        out[f.id] = false;
      }
    }),
  );
  return out;
}

export default function BrowserFeatureChecker({ t, c }: ToolProps) {
  const [res, setRes] = useState<Res | null>(null);
  const [q, setQ] = useState("");
  const [show, setShow] = useState<"all" | "yes" | "no">("all");
  const [ua, setUa] = useState("");

  useEffect(() => {
    setUa(navigator.userAgent);
    runAll().then(setRes);
  }, []);

  const total = TESTS.length;
  const yes = res ? TESTS.filter((f) => res[f.id]).length : 0;
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return TESTS.filter((f) => (!needle || f.name.toLowerCase().includes(needle)) && (show === "all" || !res || (show === "yes" ? res[f.id] : !res[f.id])));
  }, [q, show, res]);

  const report = res
    ? [`# ${t.reportTitle}`, "", `${ua}`, "", fmt(t.summary, { yes, total }), "", ...CATS.flatMap((cat) => [`## ${t[cat]}`, ...TESTS.filter((f) => f.cat === cat).map((f) => `- [${res[f.id] ? "x" : " "}] ${f.name}`), ""])].join("\n")
    : "";
  const json = res ? JSON.stringify({ userAgent: ua, supported: yes, total, features: Object.fromEntries(TESTS.map((f) => [f.name, !!res[f.id]])) }, null, 2) : "";

  return (
    <div className="space-y-4">
      <Stats>
        <Stat label={t.supported} value={res ? `${yes} / ${total}` : "…"} live />
        <Stat label={t.score} value={res ? `${Math.round((yes / total) * 100)}%` : "…"} />
        <Stat label={t.wasmLabel} value={res ? `${TESTS.filter((f) => f.cat === "wasm" && res[f.id]).length} / ${TESTS.filter((f) => f.cat === "wasm").length}` : "…"} />
        <Stat label={t.cssLabel} value={res ? `${TESTS.filter((f) => f.cat === "css" && res[f.id]).length} / ${TESTS.filter((f) => f.cat === "css").length}` : "…"} />
      </Stats>
      <Panel className="space-y-3">
        <p className="break-all font-mono text-xs text-text-tertiary" dir="ltr">
          {ua}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <SearchInput value={q} onChange={setQ} placeholder={t.search} ariaLabel={t.search} className="min-w-0 flex-1 basis-56" />
          <Segmented label={t.show} value={show} onChange={setShow} options={[{ value: "all", label: t.all }, { value: "yes", label: t.yes }, { value: "no", label: t.no }]} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => (setRes(null), runAll().then(setRes))}>
            <RefreshCw size={14} aria-hidden="true" />
            {t.rerun}
          </Button>
          <CopyButton text={report} c={c} />
          <DownloadButton data={json} filename="browser-features.json" type="application/json" c={c} label="JSON" />
        </div>
      </Panel>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {CATS.map((cat) => {
          const items = filtered.filter((f) => f.cat === cat);
          if (!items.length) return null;
          const all = TESTS.filter((f) => f.cat === cat);
          const ok = res ? all.filter((f) => res[f.id]).length : 0;
          return (
            <Panel key={cat} className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-text-primary">{t[cat]}</h3>
                <span className="text-xs tabular-nums text-text-tertiary">{res ? `${ok}/${all.length}` : ""}</span>
              </div>
              <ul className="space-y-1">
                {items.map((f) => {
                  const v = res?.[f.id];
                  return (
                    <li key={f.id} className="flex items-center gap-2 text-sm">
                      <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full ${v === undefined || v === null ? "bg-surface-section" : v ? "bg-semantic-success-muted text-semantic-success" : "bg-semantic-error-muted text-semantic-error"}`}>
                        {v === true && <CheckIcon size={12} aria-hidden="true" />}
                        {v === false && <X size={12} aria-hidden="true" />}
                      </span>
                      <span className="min-w-0 flex-1 text-text-primary" dir="ltr">
                        {f.name}
                      </span>
                      <span className="sr-only">{v ? t.yes : t.no}</span>
                    </li>
                  );
                })}
              </ul>
            </Panel>
          );
        })}
      </div>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}

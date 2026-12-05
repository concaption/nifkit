"use client";
import { useEffect, useMemo, useState } from "react";
import { Spinner } from "@/components/ui/Spinner";
import { cn } from "@/lib/utils";
import { Output, fmt, type ToolProps } from "./kit";
import { LICENSES, LOADERS } from "./_devops/licenses";
import { Grid, Pick, Section, Txt } from "./_devops/ui";

const COMMENT: Record<string, [string, string, string]> = {
  "//": ["", "// ", ""],
  "#": ["", "# ", ""],
  "/*": ["/*", " * ", " */"],
  "<!--": ["<!--", "  ", "-->"],
  "--": ["", "-- ", ""],
};

export default function LicenseGenerator({ t, c }: ToolProps) {
  const [id, setId] = useState("mit");
  const [name, setName] = useState("");
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [project, setProject] = useState("");
  const [style, setStyle] = useState("//");
  const [texts, setTexts] = useState<Record<string, string>>({});
  const meta = LICENSES.find((l) => l.id === id)!;

  useEffect(() => {
    if (texts[id]) return;
    let live = true;
    LOADERS[id]().then((m) => live && setTexts((x) => ({ ...x, [id]: m.default })));
    return () => {
      live = false;
    };
  }, [id, texts]);

  const body = texts[id];
  const text = useMemo(() => {
    if (!body) return "";
    const who = name.trim() || "[fullname]";
    return body.replace(/\[year\]/g, year.trim() || "[year]").replace(/\[fullname\]/g, who);
  }, [body, name, year]);

  const header = useMemo(() => {
    const who = name.trim() || t.yourName;
    const l = [`${project.trim() ? project.trim() + "\n" : ""}Copyright (c) ${year} ${who}`, `SPDX-License-Identifier: ${meta.spdx}`];
    if (id.startsWith("gpl") || id.startsWith("agpl") || id.startsWith("lgpl")) l.push(fmt(t.gplNotice, { spdx: meta.spdx }));
    const [open, mid, close] = COMMENT[style];
    const lines = l.join("\n").split("\n");
    return [open, ...lines.map((x) => (mid + x).trimEnd()), close].filter((x) => x !== "").join("\n") + "\n";
  }, [name, year, project, meta.spdx, id, style, t.yourName, t.gplNotice]);

  const tag = (k: string, kind: "p" | "c" | "l") => (
    <li key={k} className={cn("rounded-md px-2 py-0.5 text-xs", kind === "p" ? "bg-brand-primary-light text-text-primary" : kind === "c" ? "bg-surface-section text-text-secondary" : "bg-surface-section text-semantic-error")}>
      {t[`r_${k}`] ?? k}
    </li>
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:items-start">
        <div className="space-y-4">
          <Section title={t.choose}>
            <div className="grid gap-1.5" role="radiogroup" aria-label={t.choose}>
              {LICENSES.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  role="radio"
                  aria-checked={l.id === id}
                  onClick={() => setId(l.id)}
                  className={cn(
                    "flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-start text-sm transition-colors focus-visible:shadow-focus focus-visible:outline-none",
                    l.id === id ? "border-brand-primary bg-brand-primary-light text-text-primary" : "border-border bg-surface-card text-text-secondary hover:border-border-hover",
                  )}
                >
                  <span className="truncate">{l.title}</span>
                  <span className="shrink-0 font-mono text-[11px] text-text-tertiary" dir="ltr">
                    {l.spdx}
                  </span>
                </button>
              ))}
            </div>
          </Section>
          <Section title={t.details}>
            <Txt label={t.name} value={name} set={setName} mono={false} placeholder={t.namePh} />
            <Grid>
              <Txt label={t.year} value={year} set={setYear} hint={t.yearHint} />
              <Txt label={t.project} value={project} set={setProject} mono={false} />
            </Grid>
            {!meta.placeholders && <p className="text-xs text-text-tertiary">{t.noPlaceholders}</p>}
          </Section>
        </div>
        <div className="min-w-0 space-y-4">
          <Section title={meta.title}>
            <p className="text-sm text-text-secondary">{t[`d_${id}`]}</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <span className="label">{t.permissions}</span>
                <ul className="flex flex-wrap gap-1">{meta.permissions.map((k) => tag(k, "p"))}</ul>
              </div>
              <div>
                <span className="label">{t.conditions}</span>
                <ul className="flex flex-wrap gap-1">{meta.conditions.length ? meta.conditions.map((k) => tag(k, "c")) : <li className="text-xs text-text-tertiary">{t.none}</li>}</ul>
              </div>
              <div>
                <span className="label">{t.limitations}</span>
                <ul className="flex flex-wrap gap-1">{meta.limitations.map((k) => tag(k, "l"))}</ul>
              </div>
            </div>
          </Section>
          {body ? <Output value={text} c={c} label="LICENSE" filename="LICENSE" rows={18} /> : <Spinner />}
          <div className="space-y-2">
            <Pick label={t.headerStyle} value={style} set={setStyle} options={[{ value: "//", label: "// (JS, TS, Go, Rust, C)" }, { value: "#", label: "# (Python, shell, YAML)" }, { value: "/*", label: "/* */ (CSS, Java, C)" }, { value: "<!--", label: "<!-- --> (HTML, XML)" }, { value: "--", label: "-- (SQL, Lua)" }]} className="max-w-xs" />
            <Output value={header} c={c} label={t.header} rows={6} />
          </div>
          <p className="text-xs text-text-tertiary">{t.note}</p>
        </div>
      </div>
    </div>
  );
}

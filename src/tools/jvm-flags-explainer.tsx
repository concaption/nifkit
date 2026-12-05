"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { CopyButton, Field, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { JVM, PROPS, type JvmExtra } from "./_explain/jvm-data";
import { human, parseSize, shellSplit } from "./_explain/shell";

const SAMPLE = `java -Xms2g -Xmx2g -XX:+UseG1GC -XX:MaxGCPauseMillis=200 -XX:+HeapDumpOnOutOfMemoryError -XX:HeapDumpPath=/var/dumps -XX:MaxRAMPercentage=75 -XX:+UseConcMarkSweepGC -XX:+PrintGCDetails -Xlog:gc*:file=gc.log:time,uptime -Dspring.profiles.active=prod -Dfile.encoding=UTF-8 --add-opens java.base/java.lang=ALL-UNNAMED -javaagent:/opt/otel.jar -jar app.jar --server.port=8080`;

type Row = { raw: string; flag?: string; id?: string; cat: string; desc: string; value?: string; level: "ok" | "info" | "warn" | "error"; notes: string[] };

const BY_XX = new Map(JVM.filter((f) => f[1].startsWith("XX:")).map((f) => [f[1].slice(3).toLowerCase(), f]));
const EXACT = new Map(JVM.filter((f) => f[1].startsWith("-") && !/[:=]$/.test(f[1])).map((f) => [f[1], f]));
const PREFIX = JVM.filter((f) => f[1].startsWith("-") && f[1] !== "-D").sort((a, b) => b[1].length - a[1].length);

export default function JvmFlagsExplainer({ t, c }: ToolProps) {
  const [cmd, setCmd] = useState(SAMPLE);
  const [ver, setVer] = useState("21");
  const dc = useDeferredValue(cmd);
  const res = useMemo(() => {
    const java = Number(ver);
    let words = shellSplit(dc);
    // strip leading env assignments, "java", JAVA_OPTS=, etc.
    words = words.flatMap((w) => (/^(JAVA_OPTS|JAVA_TOOL_OPTIONS|_JAVA_OPTIONS|JDK_JAVA_OPTIONS|CATALINA_OPTS|MAVEN_OPTS|GRADLE_OPTS)=/.test(w) ? shellSplit(w.slice(w.indexOf("=") + 1)) : [w]));
    while (words.length && (/^[A-Z_][A-Z0-9_]*=/.test(words[0]) || /(^|\/)java(\.exe)?$/.test(words[0]) || words[0] === "exec")) words.shift();
    const rows: Row[] = [];
    const gcs: string[] = [];
    let unlockedExp = false,
      unlockedDiag = false;
    let xms: number | null = null,
      xmx: number | null = null,
      ramPct = false;
    const seen = new Map<string, number>();
    const status = (e: JvmExtra, notes: string[]): Row["level"] => {
      if (e.removed && java >= e.removed) {
        notes.push(fmt(t.removedIn, { v: e.removed }));
        return "error";
      }
      if (e.since && java < e.since) {
        notes.push(fmt(t.notYet, { v: e.since }));
        return "error";
      }
      if (e.deprecated && java >= e.deprecated) {
        notes.push(fmt(t.deprecatedIn, { v: e.deprecated }));
        return "warn";
      }
      return "ok";
    };
    let program: string[] | null = null;
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (program) {
        program.push(w);
        continue;
      }
      const notes: string[] = [];
      if (w.startsWith("-XX:")) {
        const body = w.slice(4);
        const m = /^([+-]?)([A-Za-z0-9_]+)(?:=(.*))?$/.exec(body);
        if (!m) {
          rows.push({ raw: w, cat: "unknown", desc: t.badSyntax, level: "error", notes });
          continue;
        }
        const [, sign, name, value] = m;
        const f = BY_XX.get(name.toLowerCase());
        const key = name.toLowerCase();
        if (seen.has(key)) notes.push(t.duplicate);
        seen.set(key, i);
        if (!f) {
          rows.push({ raw: w, flag: name, cat: "unknown", desc: t.unknownXX, value: sign ? (sign === "+" ? t.on : t.off) : value, level: "info", notes });
          continue;
        }
        const [id, , cat, e] = f;
        let level = status(e, notes);
        if (id === "unlockexp" && sign === "+") unlockedExp = true;
        if (id === "unlockdiag" && sign === "+") unlockedDiag = true;
        if (e.exp && !unlockedExp && sign !== "-") {
          notes.push(t.needsExp);
          if (level === "ok") level = "error";
        }
        if (e.diag && !unlockedDiag && sign !== "-") {
          notes.push(t.needsDiag);
          if (level === "ok") level = "error";
        }
        if (e.gc && sign === "+") gcs.push(name);
        if (id === "maxram") ramPct = true;
        if (sign && value !== undefined) notes.push(t.badSyntax);
        let shown = sign ? (sign === "+" ? t.on : t.off) : value;
        if (e.size && value) {
          const b = parseSize(value);
          if (b !== null) shown = `${value} (${human(b)})`;
        }
        if (id === "maxram" && value && Number(value) > 90) notes.push(t.ramHigh);
        rows.push({ raw: w, flag: name, id, cat, desc: t["j_" + id], value: shown, level, notes });
        continue;
      }
      if (w.startsWith("-D")) {
        const eq = w.indexOf("=");
        const k = eq < 0 ? w.slice(2) : w.slice(2, eq);
        const v = eq < 0 ? "" : w.slice(eq + 1);
        const pi = PROPS.indexOf(k);
        if (/password/i.test(k)) notes.push(t.secretWarn);
        if (k === "com.sun.management.jmxremote.authenticate" && v === "false") notes.push(t.jmxWarn);
        rows.push({ raw: w, flag: k, id: "d", cat: "props", desc: pi >= 0 ? t["jp_" + pi] : fmt(t.propGeneric, { k }), value: v, level: notes.length ? "warn" : "ok", notes });
        continue;
      }
      const exact = EXACT.get(w);
      const pre = exact ?? PREFIX.find((f) => w.startsWith(f[1]) && (f[1].endsWith(":") || /^-X(mx|ms|ss|mn)$/.test(f[1]) || f[1] === "-Xlog" || f[1] === "-ea" || f[1] === "-da" || f[1].startsWith("--")));
      if (pre) {
        const [id, flag, cat, e] = pre;
        const level = status(e, notes);
        let value: string | undefined = w.length > flag.length ? w.slice(flag.length).replace(/^[=:]/, "") : undefined;
        let raw = w;
        if (e.arg && value === undefined && i + 1 < words.length) {
          value = words[++i];
          raw = `${w} ${value}`;
        }
        if (e.size && value) {
          const b = parseSize(value);
          if (b === null) notes.push(t.badSize);
          else {
            if (id === "xms") xms = b;
            if (id === "xmx") xmx = b;
            value = `${value} (${human(b)})`;
          }
        }
        if (id === "xverify" || id === "noverify") notes.push(t.verifyWarn);
        if (id === "agentlib" && /jdwp/.test(value ?? "") && /address=(\*|0\.0\.0\.0):/.test(value ?? "")) notes.push(t.jdwpWarn);
        rows.push({ raw, flag, id, cat, desc: t["j_" + id], value, level: notes.length && level === "ok" ? "warn" : level, notes });
        if (id === "jar" || id === "m" || id === "module") program = [];
        continue;
      }
      if (!w.startsWith("-")) {
        rows.push({ raw: w, cat: "launch", desc: t.mainClass, value: w, level: "ok", notes });
        program = [];
        continue;
      }
      rows.push({ raw: w, cat: "unknown", desc: t.unknownFlag, level: "info", notes });
    }
    const warnings: string[] = [];
    if (gcs.length > 1) warnings.push(fmt(t.multiGc, { list: gcs.join(", ") }));
    if (xms !== null && xmx !== null && xms > xmx) warnings.push(t.xmsOverXmx);
    if (xmx !== null && ramPct) warnings.push(t.xmxAndPct);
    if (xmx !== null && xmx >= 32 * 1024 ** 3) warnings.push(t.oops32);
    return { rows, program, warnings, gc: gcs[gcs.length - 1], xmx };
  }, [dc, ver, t]);
  const levels = { ok: 0, info: 0, warn: 0, error: 0 };
  res.rows.forEach((r) => levels[r.level]++);
  const variant = { ok: "default", info: "info", warn: "warning", error: "error" } as const;
  const summary = res.rows.map((r) => `${r.raw}\n  ${r.desc}${r.value ? ` [${r.value}]` : ""}${r.notes.length ? `\n  ! ${r.notes.join(" ")}` : ""}`).join("\n");
  return (
    <div className="space-y-4">
      <Panel className="space-y-3">
        <Field label={t.command} htmlFor="jvm-in" hint={t.commandHint}>
          <textarea id="jvm-in" className="code-field min-h-28" dir="ltr" spellCheck={false} value={cmd} onChange={(e) => setCmd(e.target.value)} />
        </Field>
        <div className="flex flex-wrap items-end gap-3">
          <Select label={t.javaVersion} value={ver} onChange={setVer} options={["8", "11", "17", "21", "25"].map((v) => ({ value: v, label: `Java ${v}` }))} />
          <div className="ms-auto">
            <CopyButton text={summary} c={c} />
          </div>
        </div>
      </Panel>
      <Stats>
        <Stat label={t.flags} value={res.rows.length} />
        <Stat label={t.problems} value={<span className={levels.error ? "text-semantic-error" : undefined}>{levels.error}</span>} />
        <Stat label={t.warnings} value={levels.warn + res.warnings.length} />
        <Stat label={t.heap} value={res.xmx ? human(res.xmx) : t.auto} hint={res.gc ? fmt(t.gcIs, { gc: res.gc.replace(/^Use|GC$/g, "") }) : t.gcDefault} />
      </Stats>
      {res.warnings.map((w, i) => (
        <p key={i} className="rounded-xl border border-semantic-warning/40 bg-semantic-warning/10 px-3 py-2 text-sm text-text-primary">{w}</p>
      ))}
      <ul className="space-y-2">
        {res.rows.map((r, i) => (
          <li key={i} className={cn("rounded-xl border bg-surface-card p-3", r.level === "error" ? "border-semantic-error/50" : r.level === "warn" ? "border-semantic-warning/50" : "border-border")}>
            <div className="flex flex-wrap items-center gap-2">
              <code className="break-all font-mono text-[13px] font-semibold text-text-primary" dir="ltr">{r.raw}</code>
              <Badge>{t["cat_" + r.cat]}</Badge>
              {r.level !== "ok" && <Badge variant={variant[r.level]}>{t["lvl_" + r.level]}</Badge>}
            </div>
            <p className="mt-1 text-sm text-text-secondary">{r.desc}</p>
            {r.value && (
              <p className="mt-1 text-xs text-text-tertiary">
                {t.value}: <code className="break-all font-mono text-text-primary" dir="ltr">{r.value}</code>
              </p>
            )}
            {r.notes.map((n, j) => (
              <p key={j} className={cn("mt-1 text-xs", r.level === "error" ? "text-semantic-error" : "text-semantic-warning")}>{n}</p>
            ))}
          </li>
        ))}
      </ul>
      {res.program && res.program.length > 0 && (
        <p className="text-sm text-text-secondary">
          {t.programArgs} <code className="break-all font-mono" dir="ltr">{res.program.join(" ")}</code>
        </p>
      )}
    </div>
  );
}

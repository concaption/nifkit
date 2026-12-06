"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { CopyButton, Field, Panel, fmt, type ToolProps } from "./kit";
import { GIT, GLOBAL, type GitFlag } from "./_explain/git-data";
import { shellSplit } from "./_explain/shell";

const EXAMPLES = [
  "git commit -am \"Fix login bug\"",
  "git log --oneline --graph --all -n 20",
  "git push --force-with-lease -u origin feature/login",
  "git reset --hard HEAD~1",
  "git rebase -i --autosquash origin/main",
  "git clean -fdx",
  "git checkout -b hotfix v1.2.0",
  "git stash push -u -m \"wip\" && git pull --rebase && git stash pop",
  "git clone --depth 1 --branch v2.0 https://github.com/org/repo.git",
  "git -C ../app diff --staged --stat -- src/",
];

type Part = { text: string; kind: "cmd" | "flag" | "sub" | "arg" | "global" | "sep" | "unknown"; desc: string; danger?: boolean; value?: string };

export default function GitCommandExplainer({ t, c }: ToolProps) {
  const [cmd, setCmd] = useState(EXAMPLES[2]);
  const dc = useDeferredValue(cmd);
  const chains = useMemo(() => {
    // split on && || ; | (only as separate words or attached at the end)
    const words = shellSplit(dc.replace(/(&&|\|\||;|\|)/g, " $1 "));
    const groups: string[][] = [[]];
    const seps: string[] = [];
    for (const w of words) {
      if (["&&", "||", ";", "|"].includes(w)) {
        seps.push(w);
        groups.push([]);
      } else groups[groups.length - 1].push(w);
    }
    return groups.filter((g) => g.length).map((g, gi) => ({ sep: gi > 0 ? seps[gi - 1] : undefined, parts: explain(g) }));

    function findFlag(list: GitFlag[], name: string) {
      return list.findIndex((f) => f.names.includes(name));
    }
    function explain(ws: string[]): Part[] {
      const out: Part[] = [];
      let i = 0;
      if (ws[0] === "sudo") out.push({ text: ws[i++], kind: "unknown", desc: t.sudo, danger: true });
      if (ws[i] !== "git") {
        out.push({ text: ws.slice(i).join(" "), kind: "unknown", desc: t.notGit });
        return out;
      }
      out.push({ text: ws[i++], kind: "cmd", desc: t.gitItself });
      // global options
      while (i < ws.length && ws[i].startsWith("-")) {
        const w = ws[i];
        const [name, val] = w.startsWith("--") && w.includes("=") ? [w.slice(0, w.indexOf("=")), w.slice(w.indexOf("=") + 1)] : [w, undefined];
        const gi = findFlag(GLOBAL, name);
        if (gi < 0) {
          out.push({ text: w, kind: "unknown", desc: t.unknownGlobal });
          i++;
          continue;
        }
        let value = val;
        let text = w;
        if (GLOBAL[gi].arg === "req" && value === undefined && i + 1 < ws.length) {
          value = ws[++i];
          text += " " + value;
        }
        out.push({ text, kind: "global", desc: t["gg_" + gi], value });
        i++;
      }
      const name = ws[i];
      if (!name) return out;
      const def = GIT[name];
      if (!def) {
        out.push({ text: name, kind: "unknown", desc: fmt(t.unknownCmd, { name }) });
        ws.slice(i + 1).forEach((w) => out.push({ text: w, kind: "arg", desc: t.argGeneric }));
        return out;
      }
      out.push({ text: name, kind: "cmd", desc: t["g_" + name] });
      i++;
      let posIdx = 0;
      let afterDashes = false;
      const pos = (w: string) => {
        if (def.subs.length && posIdx === 0 && def.pos[0] === "sub") {
          posIdx++;
          if (def.subs.includes(w)) {
            const danger = (name === "stash" && (w === "drop" || w === "clear")) || (name === "reflog" && w === "expire");
            return out.push({ text: w, kind: "sub", desc: t[`gs_${name}_${w}`], danger });
          }
          return out.push({ text: w, kind: "unknown", desc: fmt(t.unknownSub, { name }) });
        }
        const role = afterDashes ? "paths" : def.pos[Math.min(posIdx, def.pos.length - 1)] ?? "arg";
        posIdx++;
        let desc = t["gr_" + role] ?? t.argGeneric;
        let danger = false;
        if (name === "push" && /^\+/.test(w)) {
          desc += " " + t.plusRefspec;
          danger = true;
        }
        if (name === "push" && /^:/.test(w)) {
          desc += " " + t.colonRefspec;
          danger = true;
        }
        if ((name === "checkout" || name === "restore") && (afterDashes || role === "paths")) {
          desc += " " + t.discardPaths;
          danger = true;
        }
        if (/^HEAD[~^]/.test(w) || /^[~^]/.test(w.replace(/^\w+/, ""))) desc += " " + fmt(t.relRev, { w });
        out.push({ text: w, kind: "arg", desc, danger });
      };
      for (; i < ws.length; i++) {
        const w = ws[i];
        if (afterDashes) {
          pos(w);
          continue;
        }
        if (w === "--") {
          afterDashes = true;
          out.push({ text: w, kind: "sep", desc: t.dashes });
          continue;
        }
        if (w.startsWith("--")) {
          const eq = w.indexOf("=");
          const nm = eq < 0 ? w : w.slice(0, eq);
          let fi = findFlag(def.flags, nm);
          let negated = false;
          if (fi < 0 && nm.startsWith("--no-")) {
            fi = findFlag(def.flags, "--" + nm.slice(5));
            negated = fi >= 0;
          }
          if (fi < 0) {
            out.push({ text: w, kind: "unknown", desc: t.unknownFlag });
            continue;
          }
          const f = def.flags[fi];
          let value = eq < 0 ? undefined : w.slice(eq + 1);
          let text = w;
          if (f.arg === "req" && value === undefined && !negated && i + 1 < ws.length) {
            value = ws[++i];
            text += " " + value;
          }
          out.push({ text, kind: "flag", desc: negated ? fmt(t.negated, { d: t[`gf_${name}_${fi}`] }) : t[`gf_${name}_${fi}`], danger: !!f.danger && !negated, value });
          continue;
        }
        if (/^-[A-Za-z0-9]/.test(w) && !/^-\d+$/.test(w)) {
          // bundled short options
          for (let k = 1; k < w.length; k++) {
            const nm = "-" + w[k];
            const fi = findFlag(def.flags, nm);
            if (fi < 0) {
              out.push({ text: nm, kind: "unknown", desc: t.unknownFlag });
              continue;
            }
            const f = def.flags[fi];
            if (f.arg === "req") {
              let value = w.slice(k + 1);
              let text = nm + value;
              if (!value && i + 1 < ws.length) {
                value = ws[++i];
                text = nm + " " + value;
              }
              out.push({ text, kind: "flag", desc: t[`gf_${name}_${fi}`], danger: !!f.danger, value });
              break;
            }
            out.push({ text: nm, kind: "flag", desc: t[`gf_${name}_${fi}`], danger: !!f.danger });
          }
          continue;
        }
        if (/^-\d+$/.test(w) && (name === "log" || name === "shortlog")) {
          out.push({ text: w, kind: "flag", desc: fmt(t.lastN, { n: w.slice(1) }) });
          continue;
        }
        pos(w);
      }
      return out;
    }
  }, [dc, t]);
  const all = chains.flatMap((ch) => ch.parts);
  const dangers = all.filter((p) => p.danger).length;
  const text = chains.map((ch) => (ch.sep ? `${ch.sep} ${t["sep_" + (ch.sep === "&&" ? "and" : ch.sep === "||" ? "or" : ch.sep === "|" ? "pipe" : "then")]}\n` : "") + ch.parts.map((p) => `${p.text}: ${p.desc}${p.danger ? ` (${t.careful})` : ""}`).join("\n")).join("\n");
  const color: Record<Part["kind"], string> = { cmd: "text-brand-primary", flag: "text-semantic-success", sub: "text-brand-primary", arg: "text-text-primary", global: "text-text-secondary", sep: "text-text-tertiary", unknown: "text-text-tertiary" };
  return (
    <div className="space-y-4">
      <Panel className="space-y-3">
        <Field label={t.command} htmlFor="gx-in" hint={t.commandHint}>
          <textarea id="gx-in" rows={2} className="field resize-y font-mono text-[14px]" dir="ltr" spellCheck={false} value={cmd} onChange={(e) => setCmd(e.target.value)} />
        </Field>
        <div className="flex flex-wrap items-end gap-3">
          <Select label={t.examples} value="" placeholder={t.pick} onChange={setCmd} options={EXAMPLES.map((x) => ({ value: x, label: x }))} />
          <div className="ms-auto">
            <CopyButton text={text} c={c} />
          </div>
        </div>
      </Panel>
      {dangers > 0 && <p className="rounded-xl border border-semantic-error/40 bg-semantic-error/10 px-3 py-2 text-sm text-text-primary">{fmt(t.dangerSummary, { n: dangers })}</p>}
      {chains.map((ch, ci) => (
        <div key={ci} className="space-y-2">
          {ch.sep && <p className="text-xs font-medium text-text-tertiary">{t["sep_" + (ch.sep === "&&" ? "and" : ch.sep === "||" ? "or" : ch.sep === "|" ? "pipe" : "then")]}</p>}
          <div className="panel overflow-auto font-mono text-[15px]" dir="ltr">
            {ch.parts.map((p, i) => (
              <span key={i} className={cn("me-2", color[p.kind], p.danger && "rounded-sm bg-semantic-error/15 px-1 text-semantic-error")}>
                {p.text}
              </span>
            ))}
          </div>
          <ul className="overflow-hidden rounded-2xl border border-border bg-surface-card shadow-card">
            {ch.parts.map((p, i) => (
              <li key={i} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-border px-3 py-2 text-sm last:border-0">
                <code className={cn("min-w-28 break-all font-mono text-[13px] font-semibold", color[p.kind])} dir="ltr">{p.text}</code>
                <span className="min-w-0 flex-1 basis-64 text-text-secondary">{p.desc}</span>
                {p.danger && <Badge variant="error">{t.careful}</Badge>}
              </li>
            ))}
          </ul>
        </div>
      ))}
      <p className="text-xs text-text-tertiary">{t.coverage}</p>
    </div>
  );
}

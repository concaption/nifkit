"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Check, Controls, CopyButton, Field, Segmented, type ToolProps } from "./kit";

const TYPES = ["feature", "feat", "fix", "bugfix", "hotfix", "chore", "docs", "refactor", "test", "perf", "release", "experiment", "none"];

/** Make text safe for a git ref (see git check-ref-format). */
export function slugify(s: string, sep: string, lower: boolean) {
  let x = s.normalize("NFKD").replace(/[̀-ͯ]/g, "");
  if (lower) x = x.toLowerCase();
  x = x
    .replace(/['’"`]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, sep)
    .replace(/\.{2,}/g, ".")
    .replace(new RegExp(`\\${sep}{2,}`, "g"), sep)
    .replace(new RegExp(`^[\\${sep}.]+|[\\${sep}.]+$`, "g"), "");
  return x;
}

export function cleanRef(name: string) {
  return name
    .replace(/\/{2,}/g, "/")
    .replace(/(^|\/)[.-]+/g, "$1")
    .replace(/\.lock(\/|$)/g, "$1")
    .replace(/[./-]+$/, "")
    .replace(/@\{/g, "");
}

export default function GitBranchName({ t, c }: ToolProps) {
  const [type, setType] = useState("feature");
  const [custom, setCustom] = useState("");
  const [ticket, setTicket] = useState("PROJ-1234");
  const [desc, setDesc] = useState("Add password reset email & token expiry!");
  const [user, setUser] = useState("");
  const [sep, setSep] = useState<"-" | "_">("-");
  const [prefixSep, setPrefixSep] = useState<"/" | "-">("/");
  const [lower, setLower] = useState(true);
  const [upperTicket, setUpperTicket] = useState(true);
  const [max, setMax] = useState(60);

  const prefix = type === "custom" ? slugify(custom, sep, lower) : type === "none" ? "" : type;
  const tk = ticket.trim() ? slugify(ticket.trim(), "-", false) : "";
  const tkOut = upperTicket ? tk.toUpperCase() : lower ? tk.toLowerCase() : tk;
  let words = slugify(desc, sep, lower);
  const head = [user.trim() ? slugify(user, sep, lower) : "", prefix].filter(Boolean).join("/");
  const lead = [head ? head + prefixSep : "", tkOut ? tkOut + (words ? sep : "") : ""].join("");
  const room = Math.max(0, max - lead.length);
  if (words.length > room) {
    words = words.slice(0, room);
    const cut = words.lastIndexOf(sep);
    if (cut > room * 0.5) words = words.slice(0, cut);
  }
  const name = cleanRef(lead + words);
  const cmds = [`git switch -c ${name}`, `git checkout -b ${name}`, `git push -u origin ${name}`];

  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-44">
          <Select label={t.type} value={type} onChange={setType} options={[...TYPES.map((x) => ({ value: x, label: x === "none" ? t.noPrefix : x })), { value: "custom", label: t.custom }]} />
        </div>
        {type === "custom" && (
          <Field label={t.customPrefix} className="w-40">
            <input className="field font-mono text-[13px]" dir="ltr" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="spike" />
          </Field>
        )}
        <Field label={t.ticket} className="w-40">
          <input className="field font-mono text-[13px]" dir="ltr" value={ticket} onChange={(e) => setTicket(e.target.value)} placeholder="ABC-123" />
        </Field>
        <Field label={t.description} className="min-w-[14rem] flex-1">
          <input className="field" dir="auto" value={desc} onChange={(e) => setDesc(e.target.value)} placeholder={t.descPh} />
        </Field>
        <Field label={t.user} className="w-36">
          <input className="field font-mono text-[13px]" dir="ltr" value={user} onChange={(e) => setUser(e.target.value)} placeholder="ada" />
        </Field>
      </Controls>
      <div className="panel space-y-3" aria-live="polite">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium text-text-primary">{t.branch}</span>
          <span className="text-xs text-text-tertiary">{name.length} / {max}</span>
        </div>
        <div className="flex items-center gap-2">
          <code dir="ltr" className="min-w-0 flex-1 break-all rounded-xl border border-border bg-surface-section px-4 py-3 font-mono text-[15px] text-text-primary">
            {name || "-"}
          </code>
          <CopyButton text={name} c={c} size="md" variant="primary" />
        </div>
        {cmds.map((cmd) => (
          <div key={cmd} className="flex items-center gap-2">
            <code dir="ltr" className="min-w-0 flex-1 break-all font-mono text-[13px] text-text-secondary">{cmd}</code>
            <CopyButton text={cmd} c={c} variant="ghost" />
          </div>
        ))}
      </div>
      <Controls>
        <Field label={t.wordSep}>
          <Segmented label={t.wordSep} value={sep} onChange={setSep} options={[{ value: "-", label: "kebab-case" }, { value: "_", label: "snake_case" }]} />
        </Field>
        <Field label={t.prefixSep}>
          <Segmented label={t.prefixSep} value={prefixSep} onChange={setPrefixSep} options={[{ value: "/", label: "feature/x" }, { value: "-", label: "feature-x" }]} />
        </Field>
        <div className="w-52">
          <Slider label={t.max} value={max} onChange={setMax} min={20} max={100} />
        </div>
        <Check label={t.lowercase} v={lower} set={setLower} />
        <Check label={t.upperTicket} v={upperTicket} set={setUpperTicket} />
      </Controls>
    </div>
  );
}

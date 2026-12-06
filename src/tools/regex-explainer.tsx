"use client";
import { useDeferredValue, useMemo, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/Badge";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Check, CopyButton, ErrorText, Field, Panel, fmt, type ToolProps } from "./kit";
import { parseRegex, showChar, splitLiteral, RegexSyntaxError, type ClassItem, type Node } from "./_explain/regex";

type Line = { depth: number; start: number; end: number; text: string; kind: string };

const EXAMPLES: [string, string, string][] = [
  ["email", "^[\\w.+-]+@[\\w-]+(?:\\.[\\w-]+)*\\.[a-z]{2,}$", "i"],
  ["date", "(?<year>\\d{4})-(?<month>0[1-9]|1[0-2])-(?<day>\\d{2})", ""],
  ["url", "https?:\\/\\/(?:www\\.)?[-\\w@:%.+~#=]{1,256}\\.[a-z]{2,6}\\b[-\\w@:%+.~#?&/=]*", "gi"],
  ["password", "^(?=.*[A-Z])(?=.*\\d)(?!.*\\s).{8,}$", ""],
  ["hex", "#(?:[0-9a-fA-F]{3}){1,2}\\b", "g"],
  ["repeat", "\\b(\\w+)\\s+\\1\\b", "gi"],
];

export default function RegexExplainer({ t, c }: ToolProps) {
  const [pattern, setPattern] = useState(EXAMPLES[1][1]);
  const [flags, setFlags] = useState("");
  const [hover, setHover] = useState<number | null>(null);
  const dp = useDeferredValue(pattern);
  const lit = splitLiteral(dp);
  const src = lit ? lit.src : dp;
  const fl = lit ? lit.flags : flags;

  const res = useMemo(() => {
    try {
      const { ast, groups } = parseRegex(src, fl);
      const lines: Line[] = [];
      const dotAll = fl.includes("s"),
        multi = fl.includes("m"),
        ci = fl.includes("i");
      const q = (s: string) => `"${[...s].map(showChar).join("")}"`;
      const item = (x: ClassItem) => {
        if (x.t === "range") return fmt(t.e_range, { from: q(x.from), to: q(x.to) });
        if (x.t === "char") return fmt(t.e_char, { c: q(x.value) });
        if (x.t === "nested") return fmt(t.e_nested, { raw: x.raw });
        return x.prop ? fmt(t["e_" + x.kind], { prop: x.prop }) : t["e_" + x.kind];
      };
      const how = (n: Extract<Node, { t: "quant" }>) => {
        const { min, max } = n;
        let s: string;
        if (min === 0 && max === Infinity) s = t.q_star;
        else if (min === 1 && max === Infinity) s = t.q_plus;
        else if (min === 0 && max === 1) s = t.q_opt;
        else if (min === max) s = fmt(t.q_exact, { n: min });
        else if (max === Infinity) s = fmt(t.q_min, { n: min });
        else s = fmt(t.q_range, { min, max });
        return `${s} ${n.min === n.max ? "" : n.lazy ? t.lazy : t.greedy}`.trim();
      };
      const walk = (n: Node, d: number) => {
        const push = (text: string, kind: string) => lines.push({ depth: d, start: n.start, end: n.end, text, kind });
        switch (n.t) {
          case "lit":
            push(fmt(n.text.length > 1 ? t.e_lit : t.e_litOne, { text: q(n.text) }) + (ci ? ` ${t.e_ci}` : ""), "lit");
            break;
          case "dot":
            push(dotAll ? t.e_dotAll : t.e_dot, "class");
            break;
          case "anchor":
            push(n.kind === "^" ? (multi ? t.e_startM : t.e_start) : n.kind === "$" ? (multi ? t.e_endM : t.e_end) : n.kind === "b" ? t.e_b : t.e_B, "anchor");
            break;
          case "esc":
            push(n.prop ? fmt(t["e_" + n.kind], { prop: n.prop }) : t["e_" + n.kind], "class");
            break;
          case "class":
            push(n.items.length === 0 ? (n.negate ? t.e_anyChar : t.e_never) : n.negate ? t.e_classNeg : t.e_class, "class");
            for (const x of n.items) lines.push({ depth: d + 1, start: x.start, end: x.end, text: item(x), kind: "class" });
            break;
          case "backref":
            push(typeof n.ref === "number" ? fmt(t.e_backref, { n: n.ref }) : fmt(t.e_backrefName, { name: n.ref }), "ref");
            break;
          case "empty":
            push(t.e_empty, "other");
            break;
          case "quant":
            push(fmt(t.e_quant, { how: how(n) }), "quant");
            walk(n.body, d + 1);
            break;
          case "group":
            push(
              n.kind === "cap" ? fmt(t.g_cap, { n: n.index! }) : n.kind === "named" ? fmt(t.g_named, { n: n.index!, name: n.name! }) : n.kind === "mod" ? fmt(t.g_mod, { mods: n.mods! }) : t["g_" + n.kind],
              "group",
            );
            walk(n.body, d + 1);
            break;
          case "alt":
            push(fmt(t.e_alt, { n: n.alts.length }), "alt");
            n.alts.forEach((a, k) => {
              lines.push({ depth: d + 1, start: a.start, end: a.end, text: fmt(t.e_altN, { n: k + 1 }), kind: "alt" });
              walk(a, d + 2);
            });
            break;
          case "seq":
            n.items.forEach((x) => walk(x, d));
            break;
        }
      };
      walk(ast, 0);
      return { lines, groups };
    } catch (e) {
      return { err: e instanceof RegexSyntaxError ? (e.pos >= 0 ? fmt(t.errAt, { msg: e.message, pos: e.pos + 1 }) : e.message) : String(e) };
    }
  }, [src, fl, t]);

  const plain = "lines" in res ? res.lines!.map((l) => `${"  ".repeat(l.depth)}${src.slice(l.start, l.end)}  ${l.text}`).join("\n") : "";
  const color: Record<string, string> = { lit: "text-text-primary", class: "text-semantic-success", anchor: "text-semantic-warning", group: "text-brand-primary", quant: "text-semantic-error", alt: "text-text-secondary", ref: "text-brand-primary", other: "text-text-tertiary" };
  const hl = hover !== null && "lines" in res ? res.lines![hover] : null;
  const shown: ReactNode = hl ? (
    <>
      {src.slice(0, hl.start)}
      <mark className="rounded-sm bg-brand-primary-light text-text-primary">{src.slice(hl.start, hl.end)}</mark>
      {src.slice(hl.end)}
    </>
  ) : (
    src
  );
  const FLAGS = ["g", "i", "m", "s", "u", "v", "y", "d"];
  return (
    <div className="space-y-4">
      <Panel className="space-y-3">
        <Field label={t.pattern} htmlFor="rx-p" hint={t.patternHint}>
          <textarea id="rx-p" rows={2} className="field resize-y font-mono text-[13px]" dir="ltr" spellCheck={false} value={pattern} onChange={(e) => setPattern(e.target.value)} />
        </Field>
        <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
          {!lit &&
            FLAGS.map((f) => (
              <Check
                key={f}
                label={
                  <span>
                    <code className="font-mono">{f}</code> <span className="text-text-tertiary">{t["f_" + f]}</span>
                  </span>
                }
                v={flags.includes(f)}
                set={(on) => setFlags((x) => (on ? FLAGS.filter((y) => x.includes(y) || y === f).join("") : x.replace(f, "")))}
              />
            ))}
          <div className="ms-auto">
            <Select
              label={t.examples}
              size="sm"
              value=""
              placeholder={t.pick}
              onChange={(v) => {
                const ex = EXAMPLES.find((e) => e[0] === v);
                if (ex) {
                  setPattern(ex[1]);
                  setFlags(ex[2]);
                }
              }}
              options={EXAMPLES.map(([id]) => ({ value: id, label: t["ex_" + id] }))}
            />
          </div>
        </div>
      </Panel>
      {"err" in res ? (
        <ErrorText msg={res.err} />
      ) : (
        <>
          <div className="panel overflow-auto font-mono text-[15px] leading-7" dir="ltr">
            <span className="text-text-muted">/</span>
            {shown}
            <span className="text-text-muted">/{fl}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="brand">{fmt(t.groupsN, { n: res.groups! })}</Badge>
            {[...fl].map((f) => (
              <Badge key={f}>
                {f}: {t["f_" + f]}
              </Badge>
            ))}
            <div className="ms-auto">
              <CopyButton text={plain} c={c} />
            </div>
          </div>
          <div className="overflow-auto rounded-2xl border border-border bg-surface-card shadow-card">
            <ul>
              {res.lines!.map((l, i) => (
                <li
                  key={i}
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover(i)}
                  tabIndex={0}
                  className={cn("flex items-baseline gap-3 border-b border-border px-3 py-1.5 text-sm last:border-0 focus-visible:bg-surface-section focus-visible:outline-none", hover === i && "bg-surface-section")}
                  style={{ paddingInlineStart: 12 + l.depth * 20 }}
                >
                  <code className={cn("max-w-[60%] shrink-0 break-all font-mono text-[13px] font-semibold", color[l.kind])} dir="ltr">
                    {src.slice(l.start, l.end) || "∅"}
                  </code>
                  <span className="text-text-secondary">{l.text}</span>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}

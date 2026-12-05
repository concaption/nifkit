"use client";
import { DateTimePicker } from "@/components/ui/DatePicker";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { Check, CopyButton, fmt, type ToolProps } from "./kit";
import { SYNTAXES, TOKENS, formatDate, guessPattern, parsePattern, render, type Syntax } from "./_utilities-3/datefmt";
import { CodeArea } from "./_utilities-3/ui";

const sq = (s: string) => `'${s.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
const dq = (s: string) => JSON.stringify(s);

const USAGE: Record<Syntax, (p: string) => string> = {
  dayjs: (p) => `dayjs().format(${sq(p)})`,
  datefns: (p) => `format(new Date(), ${sq(p)})`,
  strftime: (p) => `datetime.now().strftime(${dq(p)})`,
  java: (p) => `DateTimeFormatter.ofPattern(${dq(p)})`,
  dotnet: (p) => `DateTime.Now.ToString(${dq(p)})`,
  go: (p) => `time.Now().Format(${dq(p)})`,
  php: (p) => `date(${sq(p)})`,
  postgres: (p) => `to_char(now(), ${sq(p.replace(/\\'/g, "'"))})`,
  mysql: (p) => `DATE_FORMAT(NOW(), ${sq(p)})`,
};

const toLocalInput = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};

export default function DateFormatBuilder({ t, c }: ToolProps) {
  const [example, setExample] = useState("");
  const [dayFirst, setDayFirst] = useState(false);
  const [pattern, setPattern] = useState("YYYY-MM-DD[T]HH:mm:ssZ");
  const [when, setWhen] = useState(() => toLocalInput(new Date(2024, 2, 7, 14, 5, 9)));

  const onExample = (v: string, df = dayFirst) => {
    setExample(v);
    if (v.trim()) setPattern(guessPattern(v, df));
  };

  const toks = useMemo(() => parsePattern(pattern), [pattern]);
  const date = useMemo(() => {
    const d = new Date(when);
    return Number.isNaN(d.getTime()) ? new Date() : d;
  }, [when]);
  const preview = formatDate(toks, date, undefined);

  return (
    <div className="space-y-4">
      <div className="panel space-y-4">
        <CodeArea id="dfb-example" label={t.exampleLabel} value={example} onChange={(v) => onExample(v)} rows={2} placeholder="2024-03-07 14:05:09, 07/03/2024 2:05 PM, Thu, 07 Mar 2024 14:05:09 +0000" />
        <Check
          label={t.dayFirst}
          v={dayFirst}
          set={(b) => {
            setDayFirst(b);
            onExample(example, b);
          }}
        />
        <Input label={t.pattern} value={pattern} onChange={(e) => setPattern(e.target.value)} dir="ltr" className="font-mono" />
        <div>
          <p className="mb-2 text-sm font-medium text-text-primary">{t.tokens}</p>
          <div className="flex flex-wrap gap-1.5">
            {TOKENS.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setPattern((p) => p + k)}
                title={t[`tk_${k}`]}
                className="rounded-lg border border-border bg-surface-card px-2 py-1 text-xs text-text-secondary transition-colors hover:border-brand-primary hover:text-text-primary"
              >
                <code dir="ltr" className="font-mono text-text-primary">
                  {k}
                </code>{" "}
                <span className="text-text-tertiary">{formatDate([{ k }], date, undefined)}</span>
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-text-tertiary">{t.literalHint}</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <DateTimePicker seconds label={t.previewDate} value={when} onChange={setWhen} />
          <div>
            <p className="mb-1.5 text-sm font-medium text-text-primary">{t.preview}</p>
            <p dir="ltr" className="rounded-xl bg-surface-section px-4 py-2.5 text-start font-mono text-sm text-text-primary" aria-live="polite">
              {preview || " "}
            </p>
          </div>
        </div>
      </div>

      <div className="panel divide-y divide-border p-0">
        {SYNTAXES.map((s) => {
          const r = render(toks, s);
          const usage = USAGE[s](r.pattern);
          return (
            <div key={s} className="space-y-1.5 px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium text-text-primary">{t[`sx_${s}`]}</span>
                {r.missing.length > 0 && <Badge variant="warning">{fmt(t.missing, { tokens: r.missing.join(", ") })}</Badge>}
                <span className="ms-auto">
                  <CopyButton c={c} text={r.pattern} />
                </span>
              </div>
              <pre dir="ltr" className="whitespace-pre-wrap rounded-lg bg-surface-section px-2.5 py-1.5 text-start font-mono text-[13px] text-text-primary [overflow-wrap:anywhere]">
                {r.pattern}
              </pre>
              <code dir="ltr" className="block text-start font-mono text-xs text-text-tertiary [overflow-wrap:anywhere]">
                {usage}
              </code>
              {r.notes.map((n) => (
                <p key={n} className="text-xs text-semantic-warning-muted-foreground">
                  {t[`note_${n}`]}
                </p>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

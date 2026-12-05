"use client";
// Text in, one row per Unicode style out, each with its own copy button.
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { CopyButton, Output, Panel, PaneHeader, fmt, type ToolProps } from "../kit";
import { STYLES, toPlain, type StyleId } from "./unicode";

const DECOR: StyleId[] = ["strike", "slash", "underline", "doubleUnderline", "overline", "wavy", "crossAbove"];

export default function StyleList({ t, c, styles, combo = false, search = false, plain = false }: ToolProps & { styles: StyleId[]; combo?: boolean; search?: boolean; plain?: boolean }) {
  const [text, setText] = useState(t.sample ?? "");
  const [decor, setDecor] = useState<string>("none");
  const [q, setQ] = useState("");
  const rows = useMemo(() => {
    const extra = decor !== "none" ? STYLES[decor as StyleId] : null;
    return styles
      .map((id) => {
        let out = STYLES[id](text);
        if (extra && !DECOR.includes(id)) out = extra(out);
        return { id, label: t["s_" + id] ?? id, out };
      })
      .filter((r) => !q || r.label.toLowerCase().includes(q.toLowerCase()));
  }, [styles, text, decor, q, t]);

  return (
    <div className="space-y-4">
      <Panel className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="social-style-input" className="text-sm font-medium text-text-primary">
            {t.inputLabel ?? c.input}
          </label>
          <Button size="sm" variant="ghost" disabled={!text} onClick={() => setText("")}>
            {c.clear}
          </Button>
        </div>
        <Textarea id="social-style-input" value={text} onChange={(e) => setText(e.target.value)} rows={3} dir="auto" placeholder={t.placeholder} />
        {(combo || search) && (
          <div className="flex flex-wrap items-end gap-3">
            {combo && (
              <Select
                label={t.decoration}
                value={decor}
                onChange={setDecor}
                options={[{ value: "none", label: t.decorNone }, ...DECOR.map((d) => ({ value: d, label: t["s_" + d] ?? d }))]}
                containerClassName="w-full sm:w-56"
              />
            )}
            {search && (
              <div className="min-w-48 flex-1">
                <SearchInput value={q} onChange={setQ} placeholder={t.filter} ariaLabel={t.filter} />
              </div>
            )}
          </div>
        )}
        <p className="text-xs text-text-tertiary">{fmt(t.countHint, { n: rows.length })}</p>
      </Panel>

      <ul className={rows.length > 6 ? "grid gap-2 lg:grid-cols-2" : "space-y-2"}>
        {rows.map((r) => (
          <li key={r.id} className="flex min-w-0 items-center gap-3 rounded-2xl border border-border bg-surface-card px-4 py-3 shadow-xs">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-text-tertiary">{r.label}</p>
              <p className="mt-0.5 whitespace-pre-wrap break-words text-lg leading-snug text-text-primary" dir="auto">
                {r.out || " "}
              </p>
            </div>
            <CopyButton text={r.out} c={c} />
          </li>
        ))}
      </ul>

      {plain && (
        <Panel>
          <PaneHeader label={t.plainTitle} />
          <p className="mb-2 text-xs text-text-tertiary">{t.plainHint}</p>
          <Output value={toPlain(text)} c={c} label={t.plainOut} rows={3} mono={false} />
        </Panel>
      )}
    </div>
  );
}

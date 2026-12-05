"use client";
// Key / value table used for params, headers, form bodies and variables: enable toggles, descriptions,
// a trailing blank row that becomes real when you type, and a bulk-edit text mode.
import { useMemo, useRef, useState } from "react";
import { Eye, EyeOff, File as FileIcon, Trash2, Upload } from "@/components/icons";
import { Checkbox } from "@/components/ui/Checkbox";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { formatBytes } from "../kit";
import { VarInput } from "./VarInput";
import { kv, type KV } from "./types";

export type KvMode = "plain" | "form" | "vars" | "fixed";

export function toBulk(rows: KV[]) {
  return rows
    .filter((r) => r.key || r.value)
    .map((r) => `${r.on ? "" : "//"}${r.key}:${r.value}`)
    .join("\n");
}

export function fromBulk(text: string, old: KV[]): KV[] {
  const used = new Set<string>();
  return text
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .map((line) => {
      let l = line;
      let on = true;
      if (l.trimStart().startsWith("//")) {
        on = false;
        l = l.trimStart().slice(2);
      }
      const i = l.indexOf(":");
      const key = (i < 0 ? l : l.slice(0, i)).trim();
      const value = i < 0 ? "" : l.slice(i + 1).trimStart();
      const prev = old.find((o) => o.key === key && !used.has(o.id));
      if (prev) used.add(prev.id);
      return prev ? { ...prev, key, value, on } : kv(key, value, on);
    });
}

export function KvTable({
  rows,
  onChange,
  t,
  mode = "plain",
  keySuggest,
  valueSuggest,
  showDesc: showDescProp,
  label,
  warn,
}: {
  rows: KV[];
  onChange: (rows: KV[]) => void;
  t: Record<string, string>;
  mode?: KvMode;
  keySuggest?: string[];
  valueSuggest?: (key: string) => string[] | undefined;
  showDesc?: boolean;
  label: string;
  /** returns a warning for a row (e.g. a header browsers block) */
  warn?: (row: KV) => string | null;
}) {
  const [bulk, setBulk] = useState(false);
  const [bulkText, setBulkText] = useState("");
  const [descOn, setDescOn] = useState(showDescProp ?? rows.some((r) => r.desc));
  const [reveal, setReveal] = useState<Set<string>>(new Set());
  const ghost = useMemo(() => kv("", "", true, mode === "form" ? { type: "text" } : {}), [rows.length, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const fileInput = useRef<HTMLInputElement>(null);
  const fileRow = useRef<string | null>(null);

  const list = mode === "fixed" ? rows : [...rows, ghost];
  const setRow = (id: string, patch: Partial<KV>) => {
    if (id === ghost.id) onChange([...rows, { ...ghost, ...patch }]);
    else onChange(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };
  const allOn = rows.length > 0 && rows.every((r) => r.on);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">{label}</span>
        <div className="flex items-center gap-1">
          {!bulk && (
            <button type="button" onClick={() => setDescOn((v) => !v)} className="rounded-md px-2 py-0.5 text-xs text-text-secondary hover:bg-surface-section hover:text-text-primary">
              {descOn ? t.hideDesc : t.showDesc}
            </button>
          )}
          {mode !== "fixed" && mode !== "form" && (
            <button
              type="button"
              onClick={() => {
                if (!bulk) setBulkText(toBulk(rows));
                else onChange(fromBulk(bulkText, rows));
                setBulk((b) => !b);
              }}
              className="rounded-md px-2 py-0.5 text-xs text-text-secondary hover:bg-surface-section hover:text-text-primary"
            >
              {bulk ? t.keyValueEdit : t.bulkEdit}
            </button>
          )}
        </div>
      </div>
      {bulk ? (
        <div className="space-y-1">
          <textarea
            dir="ltr"
            aria-label={t.bulkEdit}
            className="code-field min-h-40"
            value={bulkText}
            onChange={(e) => {
              setBulkText(e.target.value);
              onChange(fromBulk(e.target.value, rows));
            }}
            placeholder={"key:value\n//disabled:value"}
          />
          <p className="text-xs text-text-tertiary">{t.bulkHint}</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[520px] border-collapse text-[13px]">
            <thead>
              <tr className="bg-surface-section text-start text-[11px] uppercase tracking-wider text-text-tertiary">
                <th className="w-9 px-2 py-1.5">
                  {mode !== "fixed" && rows.length > 0 && <Checkbox checked={allOn} indeterminate={!allOn && rows.some((r) => r.on)} onChange={(v) => onChange(rows.map((r) => ({ ...r, on: v })))} aria-label={t.toggleAll} />}
                </th>
                <th className="px-2 py-1.5 text-start font-semibold">{t.key}</th>
                {mode === "form" && <th className="w-24 px-2 py-1.5 text-start font-semibold">{t.type}</th>}
                <th className="px-2 py-1.5 text-start font-semibold">{t.value}</th>
                {descOn && <th className="px-2 py-1.5 text-start font-semibold">{t.description}</th>}
                <th className="w-9" />
              </tr>
            </thead>
            <tbody>
              {list.map((r) => {
                const isGhost = r.id === ghost.id;
                const w = !isGhost && warn ? warn(r) : null;
                const masked = mode === "vars" && r.secret && !reveal.has(r.id);
                return (
                  <tr key={r.id} className={cn("border-t border-border align-top", !r.on && !isGhost && "opacity-55")}>
                    <td className="px-2 py-1.5">{!isGhost && mode !== "fixed" && <Checkbox checked={r.on} onChange={(v) => setRow(r.id, { on: v })} aria-label={t.enabled} />}</td>
                    <td className="px-1 py-1">
                      {mode === "fixed" ? (
                        <span className="block px-2.5 py-1.5 font-mono text-text-secondary" dir="ltr">
                          :{r.key}
                        </span>
                      ) : (
                        <VarInput bare value={r.key} onChange={(v) => setRow(r.id, { key: v })} label={t.key} placeholder={isGhost ? t.key : ""} suggest={keySuggest} />
                      )}
                      {w && <p className="px-2.5 pb-1 text-[11px] text-semantic-warning">{w}</p>}
                    </td>
                    {mode === "form" && (
                      <td className="px-1 py-1">
                        <Select size="sm" value={r.type ?? "text"} onChange={(v) => setRow(r.id, { type: v as "text" | "file" })} options={[{ value: "text", label: t.typeText }, { value: "file", label: t.typeFile }]} />
                      </td>
                    )}
                    <td className="px-1 py-1">
                      {mode === "form" && r.type === "file" ? (
                        <div className="flex items-center gap-2 px-1 py-1">
                          <button
                            type="button"
                            onClick={() => {
                              fileRow.current = r.id;
                              fileInput.current?.click();
                            }}
                            className="inline-flex min-w-0 items-center gap-1.5 rounded-lg border border-border px-2 py-1 text-xs text-text-secondary hover:border-border-hover hover:text-text-primary"
                          >
                            {r.file ? <FileIcon size={13} aria-hidden="true" /> : <Upload size={13} aria-hidden="true" />}
                            <span className="truncate">{r.file ? `${r.fileName} (${formatBytes(r.file.size)})` : r.fileName ? `${t.chooseFile}: ${r.fileName}` : t.chooseFile}</span>
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-0.5">
                          <VarInput bare className="flex-1" type={masked ? "password" : "text"} value={r.value} onChange={(v) => setRow(r.id, { value: v })} label={t.value} placeholder={isGhost ? t.value : ""} suggest={valueSuggest?.(r.key)} />
                          {mode === "vars" && !isGhost && (
                            <IconButton
                              size="sm"
                              label={r.secret ? t.makePlain : t.makeSecret}
                              title={r.secret ? t.makePlain : t.makeSecret}
                              active={!!r.secret}
                              onClick={() => {
                                setRow(r.id, { secret: !r.secret });
                                setReveal((s) => {
                                  const n = new Set(s);
                                  n.delete(r.id);
                                  return n;
                                });
                              }}
                            >
                              {r.secret ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
                            </IconButton>
                          )}
                          {mode === "vars" && r.secret && !isGhost && (
                            <button
                              type="button"
                              className="shrink-0 rounded px-1 text-[11px] text-text-tertiary hover:text-text-primary"
                              onClick={() =>
                                setReveal((s) => {
                                  const n = new Set(s);
                                  if (n.has(r.id)) n.delete(r.id);
                                  else n.add(r.id);
                                  return n;
                                })
                              }
                            >
                              {reveal.has(r.id) ? t.hide : t.show}
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                    {descOn && (
                      <td className="px-1 py-1">
                        <input
                          dir="auto"
                          aria-label={t.description}
                          value={r.desc ?? ""}
                          placeholder={isGhost ? t.description : ""}
                          onChange={(e) => setRow(r.id, { desc: e.target.value })}
                          className="w-full rounded-md bg-transparent px-2.5 py-1.5 text-[13px] text-text-secondary outline-none hover:bg-surface-section focus:bg-surface-card focus:shadow-focus"
                        />
                      </td>
                    )}
                    <td className="px-1 py-1">
                      {!isGhost && mode !== "fixed" && (
                        <IconButton size="sm" variant="danger" label={t.removeRow} onClick={() => onChange(rows.filter((x) => x.id !== r.id))}>
                          <Trash2 size={14} aria-hidden="true" />
                        </IconButton>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <input
        ref={fileInput}
        type="file"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          const id = fileRow.current;
          if (f && id) setRow(id, { file: f, fileName: f.name, type: "file" });
          e.target.value = "";
        }}
      />
    </div>
  );
}

"use client";
import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, Controls, Panel, type ToolProps } from "./kit";
import { uniqueNames, type Table } from "./_data/csv";
import { CsvResult } from "./_data/CsvResult";
import { CsvInput, useCsv } from "./_data/ui";

const SAMPLE = `id,first_name,last_name,street,city,zip
1,Ada,Lovelace,12 St James's Square,London,SW1Y
2,Grace,Hopper,,New York,10001
3,Alan,Turing,78 Adelaide Road,Manchester,M1`;

export default function CsvMergeColumns({ t, c }: ToolProps) {
  const csv = useCsv(SAMPLE);
  const { headers } = csv.table;
  // Order of all columns; `picked` marks which are merged.
  const [order, setOrder] = useState<number[]>([]);
  const [picked, setPicked] = useState<Set<number>>(new Set([1, 2]));
  const [sep, setSep] = useState(" ");
  const [name, setName] = useState("full_name");
  const [skipEmpty, setSkipEmpty] = useState(true);
  const [trim, setTrim] = useState(true);
  const [removeOrig, setRemoveOrig] = useState(true);
  const [position, setPosition] = useState("first");

  const sig = headers.join("\u0000");
  useEffect(() => {
    setOrder(headers.map((_, i) => i));
    setPicked((p) => new Set([...p].filter((i) => i < headers.length)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  const move = (i: number, d: -1 | 1) =>
    setOrder((o) => {
      const n = [...o];
      const j = i + d;
      if (j < 0 || j >= n.length) return o;
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });

  const chosen = order.filter((i) => picked.has(i) && i < headers.length);

  const table = useMemo((): Table | null => {
    if (!headers.length || !chosen.length) return null;
    const d = sep.replace(/\\t/g, "\t").replace(/\\n/g, "\n");
    const merged = csv.table.rows.map((r) => {
      let parts = chosen.map((i) => (trim ? (r[i] ?? "").trim() : (r[i] ?? "")));
      if (skipEmpty) parts = parts.filter((p) => p !== "");
      return parts.join(d);
    });
    const keepIdx = headers.map((_, i) => i).filter((i) => !(removeOrig && picked.has(i)));
    const insertAt = position === "end" ? keepIdx.length : position === "start" ? 0 : Math.max(0, keepIdx.filter((i) => i < Math.min(...chosen)).length);
    const hs = keepIdx.map((i) => headers[i]);
    hs.splice(insertAt, 0, name || "merged");
    return {
      headers: uniqueNames(hs),
      rows: csv.table.rows.map((r, ri) => {
        const row = keepIdx.map((i) => r[i] ?? "");
        row.splice(insertAt, 0, merged[ri]);
        return row;
      }),
    };
  }, [csv.table, headers, chosen, picked, sep, name, skipEmpty, trim, removeOrig, position]);

  return (
    <div className="space-y-4">
      <Panel>
        <CsvInput csv={csv} t={t} c={c} />
      </Panel>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <Panel className="space-y-1">
          <p className="label">{t.columns}</p>
          <p className="mb-2 text-xs text-text-tertiary">{t.columnsHint}</p>
          <ul className="space-y-1">
            {order
              .filter((i) => i < headers.length)
              .map((ci, pos) => (
                <li key={ci} className="flex items-center gap-1 rounded-lg px-1 hover:bg-surface-section">
                  <div className="min-w-0 flex-1 truncate">
                    <Check
                      label={headers[ci]}
                      v={picked.has(ci)}
                      set={(v) =>
                        setPicked((p) => {
                          const n = new Set(p);
                          if (v) n.add(ci);
                          else n.delete(ci);
                          return n;
                        })
                      }
                    />
                  </div>
                  <IconButton label={c.moveUp} size="sm" disabled={pos === 0} onClick={() => move(pos, -1)}>
                    <ArrowUp size={14} />
                  </IconButton>
                  <IconButton label={c.moveDown} size="sm" disabled={pos === order.length - 1} onClick={() => move(pos, 1)}>
                    <ArrowDown size={14} />
                  </IconButton>
                </li>
              ))}
          </ul>
        </Panel>
        <div className="min-w-0 space-y-4">
          <Controls>
            <div className="w-32">
              <Input label={t.separator} value={sep} onChange={(e) => setSep(e.target.value)} dir="ltr" placeholder="\t" />
            </div>
            <div className="w-48">
              <Input label={t.newName} value={name} onChange={(e) => setName(e.target.value)} dir="auto" />
            </div>
            <Select
              label={t.position}
              size="sm"
              containerClassName="w-48"
              value={position}
              onChange={setPosition}
              options={[
                { value: "first", label: t.posFirst },
                { value: "start", label: t.posStart },
                { value: "end", label: t.posEnd },
              ]}
            />
            <Check label={t.skipEmpty} v={skipEmpty} set={setSkipEmpty} />
            <Check label={t.trim} v={trim} set={setTrim} />
            <Check label={t.removeOriginals} v={removeOrig} set={setRemoveOrig} />
          </Controls>
          {table ? <CsvResult table={table} t={t} c={c} delim={csv.eff} fileBase={csv.fileName} suffix="-merged" /> : <p className="text-sm text-text-tertiary">{t.pickTwo}</p>}
        </div>
      </div>
    </div>
  );
}

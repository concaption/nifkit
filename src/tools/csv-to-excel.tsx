"use client";
import { useCallback, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, type ToolProps } from "./kit";
import { guessDelim, parseCsv } from "./csv";
import { BookWriter } from "./_data-2/BookWriter";
import { typeCell } from "./_data-2/sheet";

const SAMPLE = `order_id,date,customer,product,qty,unit_price,paid
1001,2026-11-02,Ada Lovelace,Fountain pen,2,18.50,true
1002,2026-11-03,Linus Torvalds,"Notebook, A5",5,4.20,true
1003,2026-11-05,Grace Hopper,Blue ink,1,6.00,false
1004,2026-11-09,Alan Turing,"Desk lamp ""Pro""",1,49.99,true`;

export default function CsvToExcel({ t, c }: ToolProps) {
  const [delim, setDelim] = useState("auto");
  const [header, setHeader] = useState(true);
  const [types, setTypes] = useState(true);
  const [dates, setDates] = useState(true);
  const [sheetName, setSheetName] = useState("Sheet1");
  const parse = useCallback(
    (s: string) => {
      const rows = parseCsv(s.replace(/^\uFEFF/, ""), delim === "auto" ? guessDelim(s) : delim);
      const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
      const headers = header && rows.length ? Array.from({ length: width }, (_, i) => rows[0][i] ?? "") : Array.from({ length: width }, (_, i) => `${i + 1}`);
      const body = (header ? rows.slice(1) : rows).map((r) => Array.from({ length: width }, (_, i) => (types ? typeCell(r[i] ?? "", dates) : (r[i] ?? ""))));
      return { sheets: [{ name: sheetName || "Sheet1", headers: header ? headers : [], rows: body }] };
    },
    [delim, header, types, dates, sheetName],
  );
  return (
    <BookWriter
      t={t}
      c={c}
      initial={SAMPLE}
      accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
      inputLabel="CSV"
      parse={parse}
      controls={
        <>
          <Select
            label={t.delimiter}
            size="sm"
            containerClassName="w-44"
            value={delim}
            onChange={setDelim}
            options={[
              { value: "auto", label: t.auto },
              { value: ",", label: ", (comma)" },
              { value: ";", label: "; (semicolon)" },
              { value: "\t", label: t.tab },
              { value: "|", label: "| (pipe)" },
            ]}
          />
          <div className="w-36">
            <Input label={t.sheetName} value={sheetName} maxLength={31} onChange={(e) => setSheetName(e.target.value)} dir="auto" />
          </div>
          <Check label={t.hasHeader} v={header} set={setHeader} />
          <Check label={t.detectTypes} v={types} set={setTypes} />
          <Check label={t.detectDates} v={dates} set={setDates} disabled={!types} />
        </>
      }
    />
  );
}

"use client";
import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { DatePicker } from "@/components/ui/DatePicker";
import { Controls, CopyButton, type ToolProps } from "./kit";
import { letterValue, lifePath, nameNumber, reduce } from "./_home-life/calc";

export default function NumerologyCalculator({ t, c }: ToolProps) {
  const [name, setName] = useState("Ada Lovelace");
  const [date, setDate] = useState("1815-12-10");
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const lp = m ? lifePath(+m[1], +m[2], +m[3]) : null;
  const birthday = m ? reduce(+m[3]) : null;
  const all = nameNumber(name, "all");
  const vow = nameNumber(name, "vowels");
  const con = nameNumber(name, "consonants");
  const hasName = all.letters.length > 0;

  const cards: { key: string; value: number | null; working: string }[] = [
    { key: "lifePath", value: lp?.value ?? null, working: lp && m ? `${+m[2]} → ${lp.rm}, ${+m[3]} → ${lp.rd}, ${m[1]} → ${lp.ry}; ${lp.rm} + ${lp.rd} + ${lp.ry} = ${lp.sum} → ${lp.value}` : "" },
    { key: "destiny", value: hasName ? all.value : null, working: hasName ? `${all.letters.map(letterValue).join(" + ")} = ${all.sum} → ${all.value}` : "" },
    { key: "soul", value: vow.letters.length ? vow.value : null, working: vow.letters.length ? `${vow.letters.map((ch) => `${ch.toUpperCase()}${letterValue(ch)}`).join(" + ")} = ${vow.sum} → ${vow.value}` : "" },
    { key: "personality", value: con.letters.length ? con.value : null, working: con.letters.length ? `${con.sum} → ${con.value}` : "" },
    { key: "birthday", value: birthday, working: m ? `${+m[3]} → ${birthday}` : "" },
  ];
  const summary = cards.filter((x) => x.value !== null).map((x) => `${t[x.key]}: ${x.value}`).join("\n");

  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-full sm:w-72">
          <Input label={t.fullName} value={name} onChange={(e) => setName(e.target.value)} dir="auto" autoComplete="off" />
        </div>
        <div className="w-full sm:w-52">
          <DatePicker label={t.birthDate} value={date} onChange={setDate} />
        </div>
      </Controls>
      <p className="text-xs text-text-tertiary">{t.nameHint}</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((x) => (
          <div key={x.key} className="panel space-y-1.5">
            <p className="text-sm text-text-secondary">{t[x.key]}</p>
            <p className="text-3xl font-semibold tabular-nums text-text-primary" dir="ltr">
              {x.value ?? "-"}
            </p>
            {x.value !== null && <p className="text-sm text-text-primary">{t[`n${x.value}`]}</p>}
            <p className="text-xs text-text-tertiary">{t[`${x.key}Hint`]}</p>
            {x.working && (
              <p className="overflow-x-auto font-mono text-[11.5px] text-text-tertiary" dir="ltr">
                {x.working}
              </p>
            )}
          </div>
        ))}
      </div>
      {summary && (
        <div className="flex justify-end">
          <CopyButton text={`${name}, ${date}\n${summary}`} c={c} />
        </div>
      )}
      <div className="panel overflow-x-auto p-0">
        <table className="w-full text-center font-mono text-sm" dir="ltr">
          <caption className="border-b border-border px-4 py-3 text-start font-sans text-sm font-medium text-text-primary">{t.chart}</caption>
          <tbody>
            {[0, 1, 2].map((row) => (
              <tr key={row} className="border-t border-border">
                {Array.from({ length: 9 }, (_, i) => {
                  const code = 65 + row * 9 + i;
                  return (
                    <td key={i} className="px-2 py-1.5 text-text-primary">
                      {code <= 90 ? `${String.fromCharCode(code)} ${i + 1}` : ""}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-text-tertiary">{t.note}</p>
    </div>
  );
}

"use client";
import { CopyButton, type Common } from "../kit";
import { Table, td } from "./ui";

/** Table of decoded query parameters. */
export function QueryTable({ pairs, c, title, keyLabel, valueLabel }: { pairs: [string, string][]; c: Common; title: string; keyLabel: string; valueLabel: string }) {
  if (!pairs.length) return null;
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium text-text-primary">{title}</h3>
      <Table head={[keyLabel, valueLabel, ""]}>
        {pairs.map(([k, v], i) => (
          <tr key={i}>
            <td className={`${td} font-mono break-all`} dir="ltr">{k}</td>
            <td className={`${td} font-mono break-all`} dir="auto">{v}</td>
            <td className={`${td} w-24 text-end`}>
              <CopyButton text={v} c={c} />
            </td>
          </tr>
        ))}
      </Table>
    </div>
  );
}

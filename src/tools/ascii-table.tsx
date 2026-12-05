"use client";
import { useMemo, useState } from "react";
import { SearchInput } from "@/components/ui/SearchInput";
import { CopyButton, Field, Segmented, fmt, type ToolProps } from "./kit";
import { Table } from "./_developer-2/ui";

const ABBR = ["NUL", "SOH", "STX", "ETX", "EOT", "ENQ", "ACK", "BEL", "BS", "HT", "LF", "VT", "FF", "CR", "SO", "SI", "DLE", "DC1", "DC2", "DC3", "DC4", "NAK", "SYN", "ETB", "CAN", "EM", "SUB", "ESC", "FS", "GS", "RS", "US"];
const ESC: Record<number, string> = { 0: "\\0", 7: "\\a", 8: "\\b", 9: "\\t", 10: "\\n", 11: "\\v", 12: "\\f", 13: "\\r", 27: "\\e" };
const ENT: Record<number, string> = { 34: "&quot;", 38: "&amp;", 39: "&apos;", 60: "&lt;", 62: "&gt;" };

type Filter = "all" | "control" | "printable" | "letters" | "digits" | "punct";

export default function AsciiTable({ t, c }: ToolProps) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [bin8, setBin8] = useState<"7" | "8">("8");
  const rows = useMemo(() => {
    const out = [];
    for (let n = 0; n < 128; n++) {
      const ch = String.fromCharCode(n);
      const control = n < 32 || n === 127;
      const letter = /[A-Za-z]/.test(ch);
      const digit = /\d/.test(ch);
      const desc = control ? t[`c${n}`] : letter ? fmt(n < 91 ? t.upper : t.lower, { x: ch }) : digit ? fmt(t.digit, { x: ch }) : t[`p${n}`];
      out.push({ n, ch, control, letter, digit, desc: desc ?? "", label: control ? (n === 127 ? "DEL" : ABBR[n]) : n === 32 ? "SP" : ch });
    }
    return out;
  }, [t]);
  const needle = q.trim().toLowerCase();
  const shown = rows.filter((r) => {
    if (filter === "control" && !r.control) return false;
    if (filter === "printable" && r.control) return false;
    if (filter === "letters" && !r.letter) return false;
    if (filter === "digits" && !r.digit) return false;
    if (filter === "punct" && (r.control || r.letter || r.digit || r.n === 32)) return false;
    if (!needle) return true;
    const hex = r.n.toString(16);
    return r.ch === q.trim() || String(r.n) === needle || hex === needle.replace(/^0x/, "") || r.label.toLowerCase() === needle || r.desc.toLowerCase().includes(needle);
  });
  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-end gap-4">
        <div className="min-w-[12rem] flex-1">
          <SearchInput value={q} onChange={setQ} placeholder={t.search} />
        </div>
        <Field label={t.show}>
          <Segmented
            label={t.show}
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: t.all },
              { value: "control", label: t.control },
              { value: "printable", label: t.printable },
              { value: "letters", label: t.letters },
              { value: "digits", label: t.digits },
              { value: "punct", label: t.punct },
            ]}
          />
        </Field>
        <Field label={t.binary}>
          <Segmented label={t.binary} value={bin8} onChange={setBin8} options={[{ value: "7", label: "7-bit" }, { value: "8", label: "8-bit" }]} />
        </Field>
      </div>
      <Table
        className="max-h-[40rem]"
        head={[t.dec, t.hex, t.oct, t.bin, t.char, t.html, t.escape, t.description, ""]}
        rows={shown.map((r) => [
          <span key="d" className="font-mono">{r.n}</span>,
          <span key="h" className="font-mono">{r.n.toString(16).toUpperCase().padStart(2, "0")}</span>,
          <span key="o" className="font-mono">{r.n.toString(8).padStart(3, "0")}</span>,
          <span key="b" className="font-mono">{r.n.toString(2).padStart(Number(bin8), "0")}</span>,
          <span key="c" className={r.control || r.n === 32 ? "rounded-md bg-surface-section px-1.5 py-0.5 font-mono text-xs text-text-secondary" : "font-mono text-base font-medium"}>{r.label}</span>,
          <span key="e" className="whitespace-nowrap font-mono text-text-tertiary">&amp;#{r.n};{ENT[r.n] ? ` ${ENT[r.n]}` : ""}</span>,
          <span key="x" className="whitespace-nowrap font-mono text-text-tertiary">{r.control ? `${ESC[r.n] ?? ""} ^${String.fromCharCode(r.n === 127 ? 63 : r.n + 64)}`.trim() : r.n === 92 ? "\\\\" : r.n === 39 ? "\\'" : r.n === 34 ? '\\"' : ""}</span>,
          <span key="ds" className="text-text-secondary">{r.desc}</span>,
          r.control ? null : <CopyButton key="cp" text={r.ch} c={c} variant="ghost" />,
        ])}
      />
      {!shown.length && <p className="text-sm text-text-tertiary">{t.none}</p>}
    </div>
  );
}

"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Controls, ErrorText, Field, Output, Segmented, type ToolProps } from "./kit";
import { KVList } from "./_developer-3/ui";
import { V4_MAX, binDotted, bin32, hex32, kindOf4, parseV4, parseV6, reverse4, v4 } from "./_developer-3/ip";

/** Read IPv4 from dotted decimal, integer, hex, binary, octal-dotted or IPv4-mapped IPv6. */
function readAny(raw: string): number | null {
  const s = raw.trim().replace(/[_\s]/g, "");
  if (!s) return null;
  const d = parseV4(s);
  if (d !== null) return d;
  if (/^0x[0-9a-f]{1,8}$/i.test(s)) return parseInt(s.slice(2), 16);
  if (/^0b[01]{1,32}$/i.test(s)) return parseInt(s.slice(2), 2);
  if (/^[01]{32}$/.test(s)) return parseInt(s, 2);
  if (/^[01]{1,8}(\.[01]{1,8}){3}$/.test(s)) return parseV4(s.split(".").map((x) => parseInt(x, 2)).join("."));
  if (/^[0-9a-f]{1,2}(\.[0-9a-f]{1,2}){3}$/i.test(s) && /[a-f]/i.test(s)) return parseV4(s.split(".").map((x) => parseInt(x, 16)).join("."));
  if (/^0[0-7]*(\.0[0-7]*){3}$/.test(s)) return parseV4(s.split(".").map((x) => parseInt(x, 8)).join("."));
  if (/^\d{1,10}$/.test(s)) {
    const n = Number(s);
    return n <= V4_MAX ? n : null;
  }
  if (/^[0-9a-f]{8}$/i.test(s)) return parseInt(s, 16);
  if (s.includes(":")) {
    const b = parseV6(s);
    if (b !== null && b >> 32n === 0xffffn) return Number(b & 0xffffffffn);
    if (b !== null && b >> 32n === 0n && b > 1n) return Number(b); // IPv4-compatible (deprecated)
  }
  return null;
}

function forms(n: number) {
  const o = [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  const h = hex32(n);
  return {
    dotted: v4(n),
    integer: String(n),
    hex: "0x" + h.toUpperCase(),
    dottedHex: o.map((x) => "0x" + x.toString(16).padStart(2, "0")).join("."),
    binary: bin32(n),
    dottedBinary: binDotted(n),
    octal: o.map((x) => "0" + x.toString(8)).join("."),
    mapped: "::ffff:" + v4(n),
    mappedHex: `::ffff:${parseInt(h.slice(0, 4), 16).toString(16)}:${parseInt(h.slice(4), 16).toString(16)}`,
    sixToFour: `2002:${h.slice(0, 4)}:${h.slice(4)}::/48`,
    reverse: reverse4(n),
    url: `http://${n}/`,
  };
}

export default function IpConverter({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"single" | "bulk">("single");
  const [text, setText] = useState("192.168.0.1");
  const [bulk, setBulk] = useState("192.168.0.1\n3232235521\n0x0A000001\n::ffff:8.8.8.8");
  const n = readAny(text);
  const f = n === null ? null : forms(n);

  const bulkOut = useMemo(() => {
    const head = "input,dotted,integer,hex,binary,ipv4_mapped_ipv6";
    const rows = bulk
      .split("\n")
      .filter((l) => l.trim())
      .map((l) => {
        const x = readAny(l);
        if (x === null) return `${l.trim()},${t.invalidShort}`;
        const g = forms(x);
        return [l.trim(), g.dotted, g.integer, g.hex, g.binary, g.mapped].join(",");
      });
    return [head, ...rows].join("\n");
  }, [bulk, t.invalidShort]);

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.mode}>
          <Segmented
            value={mode}
            onChange={setMode}
            label={t.mode}
            options={[
              { value: "single", label: t.single },
              { value: "bulk", label: t.bulk },
            ]}
          />
        </Field>
        {mode === "single" && (
          <div className="min-w-64 flex-1">
            <Input label={t.input} value={text} onChange={(e) => setText(e.target.value)} dir="ltr" spellCheck={false} autoComplete="off" />
          </div>
        )}
      </Controls>
      <p className="text-xs text-text-tertiary">{t.hint}</p>
      {mode === "single" ? (
        <>
          {!f && text.trim() && <ErrorText msg={t.invalid} />}
          {f && n !== null && (
            <div className="grid items-start gap-4 lg:grid-cols-2">
              {(() => {
                const rows = [
                { label: t.dotted, value: f.dotted, highlight: true },
                { label: t.integer, value: f.integer },
                { label: t.hex, value: f.hex },
                { label: t.dottedHex, value: f.dottedHex },
                { label: t.binary, value: f.binary },
                { label: t.dottedBinary, value: f.dottedBinary },
                { label: t.octal, value: f.octal },
                { label: t.mapped, value: f.mapped },
                { label: t.mappedHex, value: f.mappedHex },
                { label: t.sixToFour, value: f.sixToFour },
                { label: t.reverse, value: f.reverse },
                { label: t.url, value: f.url },
                { label: t.type, value: t[kindOf4(n)] },];
                return (
                  <>
                    <KVList c={c} rows={rows.slice(0, 7)} />
                    <KVList c={c} rows={rows.slice(7)} />
                  </>
                );
              })()}
            </div>
          )}
        </>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Field label={t.bulkInput}>
            <textarea className="code-field min-h-72" dir="ltr" value={bulk} onChange={(e) => setBulk(e.target.value)} spellCheck={false} />
          </Field>
          <Output value={bulkOut} c={c} rows={14} filename="ip-addresses.csv" label="CSV" />
        </div>
      )}
    </div>
  );
}

"use client";
import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Codec, errText } from "./_encode/Codec";
import { convertLine, domainToAscii, domainToUnicode } from "./_encode/punycode";
import { Check, fmt, type ToolProps } from "./kit";

/** UTS #46 mapping as the browser's URL parser does it (handles ß, full-width letters, etc.). */
function browserAscii(domain: string) {
  return new URL(`http://${domain}/`).hostname;
}

export default function PunycodeConverter({ t, c }: ToolProps) {
  const [uts46, setUts46] = useState(true);
  const [rows, setRows] = useState<{ from: string; to: string; ok: boolean; msg?: string }[]>([]);
  return (
    <Codec
      t={t}
      c={c}
      ltr={false}
      encLabel={t.toAscii}
      decLabel={t.toUnicode}
      samples={{
        enc: "münchen.de\nhttps://bücher.example/katalog?q=1\nanna@café.fr\n例え.テスト\nпример.рф",
        dec: "xn--mnchen-3ya.de\nhttps://xn--bcher-kva.example/katalog?q=1\nanna@xn--caf-dma.fr\nxn--r8jz45g.xn--zckzah\nxn--e1afmkfd.xn--p1ai",
      }}
      deps={[uts46]}
      outName={(m) => (m === "enc" ? "punycode.txt" : "unicode.txt")}
      transform={(input, mode) => {
        const list: typeof rows = [];
        const out = input.split("\n").map((line) => {
          if (!line.trim()) return "";
          try {
            const conv =
              mode === "enc"
                ? (d: string) => {
                    if (uts46 && /[^\x00-\x7f]/.test(d)) {
                      try {
                        return browserAscii(d);
                      } catch {
                        /* fall back to plain Punycode */
                      }
                    }
                    return domainToAscii(d).ascii;
                  }
                : (d: string) => domainToUnicode(d).unicode;
            const r = convertLine(line, conv);
            list.push({ from: line.trim(), to: r, ok: true });
            return r;
          } catch (e) {
            list.push({ from: line.trim(), to: "", ok: false, msg: errText(t, e) });
            return line.trim();
          }
        });
        setRows(list);
        const bad = list.filter((r) => !r.ok).length;
        return { out: out.join("\n"), warn: bad ? fmt(t.someFailed, { n: bad }) : null };
      }}
      controls={(mode) => (mode === "enc" ? <Check label={t.uts46} v={uts46} set={setUts46} /> : <p className="text-sm text-text-tertiary">{t.decodeHint}</p>)}
      below={() =>
        rows.length > 0 && (
          <div className="overflow-auto rounded-2xl border border-border bg-surface-card shadow-card">
            <table className="w-full text-sm">
              <thead className="bg-surface-section text-text-secondary">
                <tr>
                  <th className="px-3 py-2 text-start font-medium">{t.colInput}</th>
                  <th className="px-3 py-2 text-start font-medium">{t.colOutput}</th>
                  <th className="px-3 py-2 text-start font-medium">{t.colStatus}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.slice(0, 1000).map((r, i) => (
                  <tr key={i}>
                    <td className="break-all px-3 py-2" dir="auto">{r.from}</td>
                    <td className="break-all px-3 py-2 font-mono text-[13px]" dir="auto">{r.to}</td>
                    <td className="px-3 py-2">{r.ok ? r.from === r.to ? <Badge>{t.unchanged}</Badge> : <Badge variant="success">{t.converted}</Badge> : <Badge variant="error">{r.msg}</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      }
    />
  );
}

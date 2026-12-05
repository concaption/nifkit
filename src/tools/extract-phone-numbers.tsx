"use client";
import { useCallback, useState } from "react";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Field, Segmented, type ToolProps } from "./kit";
import { ExtractTool } from "./_text/ExtractTool";

// Candidate: optional +, digits with common separators; validated by digit count afterwards.
const PHONE_RE = /(?:\+|00)?(?:\(?\d{1,4}\)?[\s.\-‐-―/]?){2,7}\d{2,4}(?:\s*(?:x|ext\.?|extension)\s*\d{1,6})?/gi;

export default function ExtractPhoneNumbers({ t, c }: ToolProps) {
  const [fmt, setFmt] = useState<"asIs" | "digits" | "e164">("asIs");
  const [cc, setCc] = useState("1");
  const [minDigits, setMinDigits] = useState<number | null>(7);
  const extract = useCallback(
    (s: string) => {
      const out: string[] = [];
      for (const m of s.matchAll(PHONE_RE)) {
        const raw = m[0].trim().replace(/[\s.\-/]+$/, "");
        const i = m.index ?? 0;
        if (/[\p{L}\d]/u.test(s[i - 1] ?? "") || /\d/.test(s[i + m[0].length] ?? "")) continue;
        const main = raw.replace(/\s*(?:x|ext\.?|extension)\s*\d+$/i, "");
        const digits = main.replace(/\D/g, "");
        if (digits.length < (minDigits ?? 7) || digits.length > 15) continue;
        if (/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/.test(main) || /^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}$/.test(main)) continue; // dates
        if (/^\d+\.\d+$/.test(main)) continue; // decimals
        const intl = /^(\+|00)/.test(main);
        if (fmt === "asIs") out.push(raw);
        else if (fmt === "digits") out.push((intl ? "+" : "") + digits.replace(/^00/, ""));
        else {
          const code = cc.replace(/\D/g, "");
          let d = digits.replace(/^00/, "");
          if (!intl) d = d.replace(/^0+/, "");
          out.push("+" + (intl ? d : d.startsWith(code) && d.length > 10 ? d : code + d));
        }
      }
      return out;
    },
    [fmt, cc, minDigits],
  );
  return (
    <ExtractTool
      t={t}
      c={c}
      extract={extract}
      outName="phone-numbers.txt"
      uniqueKey={(p) => p.replace(/\D/g, "")}
      initial={"Call us at (555) 123-4567 or +44 20 7946 0958.\nOffice: 555.987.6543 ext. 12 | Fax: +1-555-000-1111\nOrder #2025-11-30 is not a phone number."}
      controls={
        <>
          <Field label={t.format}>
            <Segmented
              label={t.format}
              value={fmt}
              onChange={setFmt}
              options={[
                { value: "asIs", label: t.asIs },
                { value: "digits", label: t.digits },
                { value: "e164", label: "E.164" },
              ]}
            />
          </Field>
          {fmt === "e164" && (
            <div className="w-36">
              <Input label={t.countryCode} value={cc} onChange={(e) => setCc(e.target.value)} dir="ltr" inputMode="numeric" />
            </div>
          )}
        </>
      }
      more={
        <div className="w-32">
          <NumberField label={t.minDigits} value={minDigits} onChange={setMinDigits} min={4} max={15} />
        </div>
      }
    />
  );
}

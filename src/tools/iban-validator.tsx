"use client";
import { useCallback, useMemo } from "react";
import { fmt, type ToolProps } from "./kit";
import { ListValidator, type ListRow } from "./_dev-validate/ui";
import { IBAN_LEN, IBAN_PARTS, checkDigits, mod97 } from "./_dev-validate/iban";

const SAMPLE = `DE89 3704 0044 0532 0130 00
GB29 NWBK 6016 1331 9268 19
FR14 2004 1010 0505 0001 3M02 606
NL91ABNA0417164300
CH93 0076 2011 6238 5295 7
DE89 3704 0044 0532 0130 01
PK36 SCBL 0000 0011 2345 6702
IT60 X054 2811 1010 0000 0123 456
XX12 3456 7890
GB29 NWBK 6016 1331 9268`;

export default function IbanValidator({ t, c }: ToolProps) {
  const names = useMemo(() => {
    try {
      return new Intl.DisplayNames(["en"], { type: "region" });
    } catch {
      return null;
    }
  }, []);
  const validate = useCallback(
    (entry: string): ListRow => {
      const s = entry.replace(/^IBAN[:\s]*/i, "").replace(/[\s-]/g, "").toUpperCase();
      const bad = (reason: string, cells = ["", "", ""], details?: [string, string][]): ListRow => ({ input: entry, ok: false, reason, cells, details });
      if (!/^[A-Z0-9]+$/.test(s)) return bad(t.r_chars);
      const cc = s.slice(0, 2);
      if (!/^[A-Z]{2}$/.test(cc)) return bad(t.r_country);
      const want = IBAN_LEN[cc];
      const country = (names?.of(cc) ?? cc) + ` (${cc})`;
      if (!want) return bad(fmt(t.r_noIban, { cc }));
      if (!/^\d{2}$/.test(s.slice(2, 4))) return bad(t.r_checkFormat);
      const bban = s.slice(4);
      const grouped = s.replace(/(.{4})/g, "$1 ").trim();
      const parts = IBAN_PARTS[cc];
      const bank = parts ? bban.slice(parts[0], parts[0] + parts[1]) : "";
      const branch = parts && parts[2] != null ? bban.slice(parts[2], parts[2] + (parts[3] ?? 0)) : "";
      const expected = checkDigits(cc, bban);
      const details: [string, string][] = [
        [t.country, country],
        [t.formatted, grouped],
        [t.electronic, s],
        [t.check, s.slice(2, 4) + (s.slice(2, 4) === expected ? "" : ` (${t.shouldBe} ${expected})`)],
        ["BBAN", bban],
        [t.bank, bank],
        [t.branch, branch],
        [t.lengthCol, `${s.length} / ${want}`],
        ["SEPA", SEPA.has(cc) ? t.yes : t.no],
      ];
      const cells = [country, grouped, bank];
      if (s.length !== want) return bad(fmt(t.r_length, { n: s.length, want, cc }), cells, details);
      if (mod97(bban + s.slice(0, 4)) !== 1) return bad(fmt(t.r_mod, { d: expected }), cells, details);
      return { input: entry, ok: true, cells, details };
    },
    [t, names],
  );
  return <ListValidator t={t} c={c} id="iban-validator-in" sample={SAMPLE} validate={validate} headers={[t.country, t.formatted, t.bank]} filename="ibans" placeholder={t.placeholder} />;
}

const SEPA = new Set("AD AT BE BG CH CY CZ DE DK EE ES FI FR GB GI GR HR HU IE IS IT LI LT LU LV MC MT NL NO PL PT RO SE SI SK SM VA".split(" "));

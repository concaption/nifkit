"use client";
import { useCallback, useMemo } from "react";
import { fmt, type ToolProps } from "./kit";
import { ListValidator, type ListRow } from "./_dev-validate/ui";

const SAMPLE = `DEUTDEFF
DEUTDEFF500
NWBKGB2L
BNPAFRPPXXX
CHASUS33
HBUKGB4B
SCBLPKKX
DEUT DE FF
BOFAXX33
CITI US 3
UBSWCHZH80A
abnanl2a`;

export default function SwiftCodeValidator({ t, c }: ToolProps) {
  const names = useMemo(() => {
    try {
      return new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
    } catch {
      return null;
    }
  }, []);
  const validate = useCallback(
    (entry: string): ListRow => {
      const raw = entry.replace(/[\s-]/g, "");
      const s = raw.toUpperCase();
      const bad = (reason: string): ListRow => ({ input: entry, ok: false, reason, cells: ["", "", "", ""] });
      if (s.length !== 8 && s.length !== 11) return bad(fmt(t.r_length, { n: s.length }));
      if (!/^[A-Z0-9]+$/.test(s)) return bad(t.r_chars);
      if (!/^[A-Z]{4}/.test(s)) return bad(t.r_bank);
      const cc = s.slice(4, 6);
      if (!/^[A-Z]{2}$/.test(cc)) return bad(t.r_country);
      const countryName = cc === "XK" ? "Kosovo" : names?.of(cc);
      if (!countryName || countryName === cc) return bad(fmt(t.r_unknownCountry, { cc }));
      const loc = s.slice(6, 8);
      const branch = s.length === 11 ? s.slice(8) : "XXX";
      const notes: string[] = [];
      if (raw !== s) notes.push(t.r_lower);
      if (loc[1] === "0") notes.push(t.r_test);
      const locNote = loc[1] === "0" ? t.locTest : loc[1] === "1" ? t.locPassive : loc[1] === "2" ? t.locReverse : t.locNormal;
      return {
        input: entry,
        ok: true,
        warn: loc[1] === "0",
        reason: notes.join(" ") || undefined,
        cells: [s.slice(0, 4), `${countryName} (${cc})`, loc, branch],
        details: [
          ["BIC", s],
          [t.bic11, s.length === 8 ? s + "XXX" : s],
          [t.bank, s.slice(0, 4)],
          [t.country, `${countryName} (${cc})`],
          [t.location, `${loc} - ${locNote}`],
          [t.branch, branch === "XXX" ? `XXX - ${t.headOffice}` : branch],
        ],
      };
    },
    [t, names],
  );
  return <ListValidator t={t} c={c} id="swift-validator-in" sample={SAMPLE} validate={validate} headers={[t.bank, t.country, t.location, t.branch]} filename="swift-codes" placeholder={t.placeholder} />;
}

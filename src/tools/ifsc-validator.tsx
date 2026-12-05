"use client";
import { useCallback } from "react";
import { fmt, type ToolProps } from "./kit";
import { ListValidator, type ListRow } from "./_dev-validate/ui";

const SAMPLE = `SBIN0001234
HDFC0000128
ICIC0006621
UTIB0000004
sbin0005943
KKBK0ABCDEF
SBIN1001234
HDFC000012
PUNB0244200
YESB0000001`;

// Common bank codes (first four letters) from RBI's published list.
const BANKS: Record<string, string> = {
  SBIN: "State Bank of India", HDFC: "HDFC Bank", ICIC: "ICICI Bank", UTIB: "Axis Bank", PUNB: "Punjab National Bank", BARB: "Bank of Baroda", CNRB: "Canara Bank", UBIN: "Union Bank of India", BKID: "Bank of India", IOBA: "Indian Overseas Bank", IDIB: "Indian Bank", KKBK: "Kotak Mahindra Bank", YESB: "Yes Bank", INDB: "IndusInd Bank", FDRL: "Federal Bank", CBIN: "Central Bank of India", MAHB: "Bank of Maharashtra", UCBA: "UCO Bank", PSIB: "Punjab and Sind Bank", IDFB: "IDFC First Bank", RATN: "RBL Bank", KARB: "Karnataka Bank", KVBL: "Karur Vysya Bank", SIBL: "South Indian Bank", CIUB: "City Union Bank", DLXB: "Dhanlaxmi Bank", JAKA: "Jammu and Kashmir Bank", TMBL: "Tamilnad Mercantile Bank", CSBK: "CSB Bank", BDBL: "Bandhan Bank", AUBL: "AU Small Finance Bank", ESFB: "Equitas Small Finance Bank", UJVN: "Ujjivan Small Finance Bank", PYTM: "Paytm Payments Bank", AIRP: "Airtel Payments Bank", FINO: "Fino Payments Bank", IPOS: "India Post Payments Bank", DBSS: "DBS Bank India", HSBC: "HSBC", SCBL: "Standard Chartered Bank", CITI: "Citibank", DEUT: "Deutsche Bank", BOFA: "Bank of America", RBIS: "Reserve Bank of India", IBKL: "IDBI Bank", NKGS: "NKGSB Co-operative Bank", SVCB: "SVC Co-operative Bank", COSB: "Cosmos Co-operative Bank", SRCB: "Saraswat Co-operative Bank", ABHY: "Abhyudaya Co-operative Bank", HSBN: "HSBC (former)", NESF: "North East Small Finance Bank", JSFB: "Jana Small Finance Bank", SURY: "Suryoday Small Finance Bank", USFB: "Unity Small Finance Bank", ANDB: "Andhra Bank (merged into Union Bank)", CORP: "Corporation Bank (merged into Union Bank)", ORBC: "Oriental Bank of Commerce (merged into PNB)", UTBI: "United Bank of India (merged into PNB)", SYNB: "Syndicate Bank (merged into Canara Bank)", ALLA: "Allahabad Bank (merged into Indian Bank)", VIJB: "Vijaya Bank (merged into Bank of Baroda)", BKDN: "Dena Bank (merged into Bank of Baroda)", LAVB: "Lakshmi Vilas Bank (merged into DBS)",
};

export default function IfscValidator({ t, c }: ToolProps) {
  const validate = useCallback(
    (entry: string): ListRow => {
      const raw = entry.replace(/\s/g, "");
      const s = raw.toUpperCase();
      const bad = (reason: string): ListRow => ({ input: entry, ok: false, reason, cells: ["", "", ""] });
      if (s.length !== 11) return bad(fmt(t.r_length, { n: s.length }));
      if (!/^[A-Z]{4}/.test(s)) return bad(t.r_bank);
      if (s[4] !== "0") return bad(t.r_zero);
      if (!/^[A-Z0-9]{6}$/.test(s.slice(5))) return bad(t.r_branch);
      const bank = s.slice(0, 4);
      const branch = s.slice(5);
      const name = BANKS[bank] ?? "";
      const notes = [raw !== s ? t.r_lower : "", !name ? t.r_unknownBank : ""].filter(Boolean);
      return {
        input: entry,
        ok: true,
        warn: notes.length > 0,
        reason: notes.join(" ") || undefined,
        cells: [bank, name, branch],
        details: [
          ["IFSC", s],
          [t.bankCode, bank],
          [t.bankName, name || t.notInList],
          [t.reserved, "0"],
          [t.branchCode, branch],
          [t.micrHint, /^\d{6}$/.test(branch) ? t.numeric : t.alnum],
        ],
      };
    },
    [t],
  );
  return <ListValidator t={t} c={c} id="ifsc-validator-in" sample={SAMPLE} validate={validate} headers={[t.bankCode, t.bankName, t.branchCode]} filename="ifsc-codes" placeholder={t.placeholder} />;
}

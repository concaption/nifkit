// IBAN lengths from the SWIFT IBAN registry, plus where the bank (and branch) code sits for common countries.
export const IBAN_LEN: Record<string, number> = Object.fromEntries(
  "AD24 AE23 AL28 AT20 AZ28 BA20 BE16 BG22 BH22 BI27 BR29 BY28 CH21 CR22 CY28 CZ24 DE22 DJ27 DK18 DO28 EE20 EG29 ES24 FI18 FK18 FO18 FR27 GB22 GE22 GI23 GL18 GR27 GT28 HN28 HR21 HU28 IE22 IL23 IQ23 IS26 IT27 JO30 KW30 KZ20 LB28 LC32 LI21 LT20 LU20 LV21 LY25 MC27 MD24 ME22 MK19 MN20 MR27 MT31 MU30 NI28 NL18 NO15 OM23 PK24 PL28 PS29 PT25 QA29 RO24 RS22 RU33 SA24 SC31 SD18 SE24 SI19 SK24 SM27 SO23 ST25 SV28 TL23 TN24 TR26 UA29 VA22 VG24 XK20 YE30"
    .split(" ")
    .map((s) => [s.slice(0, 2), Number(s.slice(2))]),
);

// [bankStart, bankLen, branchStart, branchLen] inside the BBAN (after the 4 first characters).
export const IBAN_PARTS: Record<string, [number, number, number?, number?]> = {
  AT: [0, 5],
  BE: [0, 3],
  BR: [0, 8, 8, 5],
  CH: [0, 5],
  CZ: [0, 4],
  DE: [0, 8],
  DK: [0, 4],
  ES: [0, 4, 4, 4],
  FI: [0, 3],
  FR: [0, 5, 5, 5],
  GB: [0, 4, 4, 6],
  GR: [0, 3, 3, 4],
  HR: [0, 7],
  HU: [0, 3, 3, 4],
  IE: [0, 4, 4, 6],
  IT: [1, 5, 6, 5],
  LU: [0, 3],
  NL: [0, 4],
  NO: [0, 4],
  PK: [0, 4],
  PL: [0, 3, 3, 4],
  PT: [0, 4, 4, 4],
  RO: [0, 4],
  SA: [0, 2],
  AE: [0, 3],
  SE: [0, 3],
  SK: [0, 4],
  TR: [0, 5],
  BG: [0, 4, 4, 4],
  CY: [0, 3, 3, 5],
  EE: [0, 2],
  LT: [0, 5],
  LV: [0, 4],
  MT: [0, 4, 4, 5],
  SI: [0, 5],
  IS: [0, 4],
  IL: [0, 3, 3, 3],
  QA: [0, 4],
  KW: [0, 4],
  JO: [0, 4, 4, 4],
  EG: [0, 4, 4, 4],
  UA: [0, 6],
};

/** ISO 7064 mod 97-10 over the rearranged IBAN. */
export function mod97(s: string) {
  let r = 0;
  for (const ch of s) {
    const v = /[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch;
    for (const d of v) r = (r * 10 + (d.charCodeAt(0) - 48)) % 97;
  }
  return r;
}

export function checkDigits(country: string, bban: string) {
  const r = mod97(bban + country + "00");
  return String(98 - r).padStart(2, "0");
}

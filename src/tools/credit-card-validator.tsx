"use client";
import { useCallback, useState } from "react";
import { Check, Controls, fmt, type ToolProps } from "./kit";
import { ListValidator, type ListRow } from "./_dev-validate/ui";

const SAMPLE = `4111 1111 1111 1111
5555-5555-5555-4444
3782 822463 10005
6011 1111 1111 1117
3530 1113 3330 0000
4111 1111 1111 1112
6200 0000 0000 0005
3056 9309 0259 04
1234 5678
2223 0031 2200 3222`;

type Net = { id: string; name: string; test: (d: string) => boolean; lengths: number[]; luhn?: boolean };
const rng = (d: string, len: number, lo: number, hi: number) => {
  const n = Number(d.slice(0, len));
  return d.length >= len && n >= lo && n <= hi;
};
// Order matters: more specific prefixes first.
const NETS: Net[] = [
  { id: "amex", name: "American Express", test: (d) => /^3[47]/.test(d), lengths: [15] },
  { id: "diners", name: "Diners Club", test: (d) => /^3(0[0-59]|[689])/.test(d), lengths: [14, 15, 16, 17, 18, 19] },
  { id: "jcb", name: "JCB", test: (d) => rng(d, 4, 3528, 3589), lengths: [16, 17, 18, 19] },
  { id: "mir", name: "Mir", test: (d) => rng(d, 4, 2200, 2204), lengths: [16, 17, 18, 19] },
  { id: "mastercard", name: "Mastercard", test: (d) => rng(d, 2, 51, 55) || rng(d, 4, 2221, 2720), lengths: [16] },
  { id: "troy", name: "Troy", test: (d) => /^9792/.test(d), lengths: [16] },
  { id: "elo", name: "Elo", test: (d) => /^(4011(78|79)|43(1274|8935)|45(1416|7393|763(1|2))|50(4175|6699|67[0-7]\d|9000)|627780|63(6297|6368)|650(03[1-3]|4[0-9]{2}|5[0-2]\d)|65(16[5-9]|5[0-4]))/.test(d), lengths: [16] },
  { id: "visa", name: "Visa", test: (d) => /^4/.test(d), lengths: [13, 16, 19] },
  { id: "discover", name: "Discover", test: (d) => /^(6011|64[4-9]|65)/.test(d) || rng(d, 6, 622126, 622925), lengths: [16, 17, 18, 19] },
  { id: "rupay", name: "RuPay", test: (d) => /^(60|65|81|82|508|353|356)/.test(d), lengths: [16] },
  { id: "unionpay", name: "UnionPay", test: (d) => /^(62|81)/.test(d), lengths: [16, 17, 18, 19], luhn: false },
  { id: "maestro", name: "Maestro", test: (d) => /^(5018|5020|5038|5893|6304|6759|676[1-3]|50|5[6-9]|6)/.test(d), lengths: [12, 13, 14, 15, 16, 17, 18, 19] },
  { id: "verve", name: "Verve", test: (d) => rng(d, 6, 506099, 506198) || rng(d, 6, 650002, 650027), lengths: [16, 18, 19] },
  { id: "uatp", name: "UATP", test: (d) => /^1/.test(d), lengths: [15] },
];

function luhnOk(d: string) {
  let sum = 0;
  for (let i = 0; i < d.length; i++) {
    let x = d.charCodeAt(d.length - 1 - i) - 48;
    if (i % 2 === 1) {
      x *= 2;
      if (x > 9) x -= 9;
    }
    sum += x;
  }
  return sum % 10 === 0;
}
function checkDigitFor(body: string) {
  for (let k = 0; k < 10; k++) if (luhnOk(body + k)) return k;
  return 0;
}
function group(d: string, id: string) {
  const pattern = id === "amex" ? [4, 6, 5] : id === "diners" && d.length === 14 ? [4, 6, 4] : d.length === 19 ? [4, 4, 4, 4, 3] : null;
  if (!pattern) return d.replace(/(.{4})/g, "$1 ").trim();
  let i = 0;
  return pattern.map((n) => d.slice(i, (i += n))).filter(Boolean).join(" ");
}

export default function CreditCardValidator({ t, c }: ToolProps) {
  const [mask, setMask] = useState(false);
  const validate = useCallback(
    (entry: string): ListRow => {
      const digits = entry.replace(/[\s-]/g, "");
      const show = (s: string) => (mask && s.length > 10 ? s.slice(0, 6) + "*".repeat(s.length - 10) + s.slice(-4) : s);
      const input = mask ? show(digits) : entry;
      const bad = (reason: string, cells = ["", "", ""]): ListRow => ({ input, ok: false, reason, cells });
      if (!/^\d+$/.test(digits)) return bad(t.r_chars);
      if (digits.length < 12 || digits.length > 19) return bad(fmt(t.r_length, { n: digits.length }));
      const net = NETS.find((n) => n.test(digits));
      const luhn = luhnOk(digits);
      const lenOk = net ? net.lengths.includes(digits.length) : true;
      const expected = checkDigitFor(digits.slice(0, -1));
      const formatted = show(group(digits, net?.id ?? ""));
      const details: [string, string][] = [
        [t.network, net?.name ?? t.unknown],
        [t.formatted, formatted],
        [t.lengthCol, String(digits.length) + (net ? ` (${t.expected} ${net.lengths.join(", ")})` : "")],
        [t.luhn, luhn ? t.pass : t.fail],
        [t.checkDigit, `${digits.slice(-1)}${luhn ? "" : ` (${t.shouldBe} ${expected})`}`],
        ["IIN / BIN", show(digits.slice(0, 6)).slice(0, 6)],
        [t.industry, t[`mii${digits[0]}`] ?? ""],
      ];
      const cells = [net?.name ?? t.unknown, formatted, luhn ? t.pass : t.fail];
      if (!luhn && net?.luhn !== false) return { ...bad(fmt(t.r_luhn, { d: expected }), cells), details };
      if (!lenOk) return { ...bad(fmt(t.r_netLength, { net: net!.name, n: digits.length }), cells), details };
      const notes = [!net ? t.r_unknownNet : "", !luhn && net?.luhn === false ? t.r_noLuhn : ""].filter(Boolean);
      return { input, ok: true, warn: notes.length > 0, reason: notes.join(" ") || undefined, cells, details };
    },
    [t, mask],
  );
  return (
    <ListValidator
      t={t}
      c={c}
      id="card-validator-in"
      sample={SAMPLE}
      validate={validate}
      headers={[t.network, t.formatted, t.luhn]}
      filename="cards"
      placeholder={t.placeholder}
      controls={
        <Controls>
          <Check label={t.optMask} v={mask} set={setMask} />
          <p className="basis-full text-xs text-text-tertiary">{t.note}</p>
        </Controls>
      }
    />
  );
}

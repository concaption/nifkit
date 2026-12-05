// Hamming code core: any number of data bits, even or odd parity, optional SECDED overall parity bit.
// Positions are 1-based; parity bits sit at powers of two. The SECDED bit is position 0.

export const isPow2 = (x: number) => x > 0 && (x & (x - 1)) === 0;

export function parityCount(m: number) {
  let r = 0;
  while ((1 << r) < m + r + 1) r++;
  return r;
}

export type Check = { p: number; positions: number[]; ones: number; value: number };

/** Encode data bits (d1 first). Returns the codeword indexed by position (index 0 = SECDED bit or unused). */
export function hammingEncode(data: number[], odd: boolean, secded: boolean) {
  const m = data.length;
  const r = parityCount(m);
  const n = m + r;
  const word = Array(n + 1).fill(0);
  const label: string[] = Array(n + 1).fill("");
  let k = 0;
  for (let pos = 1; pos <= n; pos++) {
    if (isPow2(pos)) label[pos] = "p" + pos;
    else {
      label[pos] = "d" + (k + 1);
      word[pos] = data[k++];
    }
  }
  const checks: Check[] = [];
  for (let i = 0; i < r; i++) {
    const p = 1 << i;
    const positions: number[] = [];
    for (let pos = 1; pos <= n; pos++) if (pos & p && pos !== p) positions.push(pos);
    const ones = positions.reduce((a, pos) => a + word[pos], 0);
    word[p] = (ones % 2) ^ (odd ? 1 : 0);
    checks.push({ p, positions, ones, value: word[p] });
  }
  if (secded) {
    const ones = word.slice(1).reduce((a, b) => a + b, 0);
    word[0] = (ones % 2) ^ (odd ? 1 : 0);
    label[0] = "p0";
  }
  return { n, r, m, word, label, checks, secded };
}

export type DecodeResult = {
  n: number;
  r: number;
  syndrome: number;
  checks: { p: number; positions: number[]; ones: number; fail: number }[];
  overallFail: number | null;
  status: "ok" | "corrected" | "corrected-p0" | "double" | "invalid";
  errorPos: number | null;
  corrected: number[];
  data: number[];
  label: string[];
};

/** Decode a received word. `word[0]` is the SECDED bit when `secded`, positions 1..n follow. */
export function hammingDecode(word: number[], odd: boolean, secded: boolean): DecodeResult {
  const n = word.length - 1;
  let r = 0;
  while ((1 << r) <= n) r++;
  const label: string[] = Array(n + 1).fill("");
  let k = 0;
  for (let pos = 1; pos <= n; pos++) label[pos] = isPow2(pos) ? "p" + pos : "d" + ++k;
  if (secded) label[0] = "p0";
  const checks = [];
  let syndrome = 0;
  for (let i = 0; i < r; i++) {
    const p = 1 << i;
    const positions: number[] = [];
    for (let pos = 1; pos <= n; pos++) if (pos & p) positions.push(pos);
    const ones = positions.reduce((a, pos) => a + word[pos], 0);
    const fail = (ones % 2) ^ (odd ? 1 : 0);
    if (fail) syndrome |= p;
    checks.push({ p, positions, ones, fail });
  }
  let overallFail: number | null = null;
  if (secded) {
    const ones = word.reduce((a, b) => a + b, 0);
    overallFail = (ones % 2) ^ (odd ? 1 : 0);
  }
  const corrected = word.slice();
  let status: DecodeResult["status"] = "ok";
  let errorPos: number | null = null;
  if (secded) {
    if (syndrome && overallFail) status = "corrected";
    else if (syndrome && !overallFail) status = "double";
    else if (!syndrome && overallFail) status = "corrected-p0";
  } else if (syndrome) status = "corrected";
  if (status === "corrected") {
    if (syndrome > n) status = "invalid";
    else {
      errorPos = syndrome;
      corrected[syndrome] ^= 1;
    }
  } else if (status === "corrected-p0") {
    errorPos = 0;
    corrected[0] ^= 1;
  }
  const data: number[] = [];
  for (let pos = 1; pos <= n; pos++) if (!isPow2(pos)) data.push(corrected[pos]);
  return { n, r, syndrome, checks, overallFail, status, errorPos, corrected, data, label };
}

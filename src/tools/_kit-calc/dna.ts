// DNA / RNA sequence toolkit: FASTA parsing and writing, IUPAC-aware complement, transcription,
// translation with the NCBI genetic code tables, six-frame ORF finding, codon usage, GC content,
// molecular weight and melting temperature (basic, salt-adjusted and SantaLucia 1998 nearest-neighbour).

export type SeqRecord = { id: string; desc: string; seq: string };

/** Parse FASTA (one or many records) or a bare sequence. Digits, spaces and line breaks inside sequences are ignored. */
export function parseFasta(text: string): SeqRecord[] {
  const src = text.replace(/\r/g, "");
  if (!src.trim()) return [];
  const out: SeqRecord[] = [];
  if (!/^\s*[>;]/.test(src)) return [{ id: "sequence", desc: "", seq: clean(src) }];
  let cur: SeqRecord | null = null;
  for (const line of src.split("\n")) {
    if (line.startsWith(">")) {
      const h = line.slice(1).trim();
      const sp = h.search(/\s/);
      cur = { id: sp < 0 ? h || `seq${out.length + 1}` : h.slice(0, sp), desc: sp < 0 ? "" : h.slice(sp + 1).trim(), seq: "" };
      out.push(cur);
    } else if (line.startsWith(";")) continue;
    else if (cur) cur.seq += clean(line);
  }
  return out;
}

const clean = (s: string) => s.replace(/[\s\d*]/g, "");

export function toFasta(recs: SeqRecord[], width = 60): string {
  return recs
    .map((r) => {
      const lines = width > 0 ? (r.seq.match(new RegExp(`.{1,${width}}`, "g")) ?? [""]) : [r.seq];
      return `>${r.id}${r.desc ? " " + r.desc : ""}\n${lines.join("\n")}`;
    })
    .join("\n");
}

const VALID_NT = /[ACGTUNRYSWKMBDHVacgtunryswkmbdhv.-]/;
/** Characters that are not nucleotides or IUPAC codes, with counts. */
export function invalidChars(seq: string): string[] {
  return Array.from(new Set(Array.from(seq).filter((c) => !VALID_NT.test(c))));
}

export const isRna = (seq: string) => /[Uu]/.test(seq) && !/[Tt]/.test(seq);

const COMP: Record<string, string> = { A: "T", T: "A", U: "A", G: "C", C: "G", R: "Y", Y: "R", S: "S", W: "W", K: "M", M: "K", B: "V", V: "B", D: "H", H: "D", N: "N", ".": ".", "-": "-" };

/** IUPAC complement, keeping case. RNA input gives RNA output (A pairs with U). */
export function complement(seq: string): string {
  const rna = isRna(seq);
  let out = "";
  for (const ch of seq) {
    const up = ch.toUpperCase();
    let c = COMP[up] ?? up;
    if (rna && c === "T") c = "U";
    out += ch === up ? c : c.toLowerCase();
  }
  return out;
}
export const reverse = (seq: string) => Array.from(seq).reverse().join("");
export const reverseComplement = (seq: string) => reverse(complement(seq));
export const transcribe = (seq: string) => seq.replace(/T/g, "U").replace(/t/g, "u");
export const backTranscribe = (seq: string) => seq.replace(/U/g, "T").replace(/u/g, "t");

/* ------------------------------------------------------------- genetic code */

const BASES = "TCAG";
const STANDARD = "FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG";

/** NCBI translation tables as differences from the standard code. */
const TABLE_DIFF: Record<number, Record<string, string>> = {
  1: {},
  2: { AGA: "*", AGG: "*", ATA: "M", TGA: "W" },
  3: { ATA: "M", CTT: "T", CTC: "T", CTA: "T", CTG: "T", TGA: "W" },
  4: { TGA: "W" },
  5: { AGA: "S", AGG: "S", ATA: "M", TGA: "W" },
  6: { TAA: "Q", TAG: "Q" },
  9: { AAA: "N", AGA: "S", AGG: "S", TGA: "W" },
  10: { TGA: "C" },
  11: {},
  12: { CTG: "S" },
  13: { AGA: "G", AGG: "G", ATA: "M", TGA: "W" },
  14: { AAA: "N", AGA: "S", AGG: "S", TAA: "Y", TGA: "W" },
  16: { TAG: "L" },
  21: { TGA: "W", ATA: "M", AGA: "S", AGG: "S", AAA: "N" },
  22: { TCA: "*", TAG: "L" },
  23: { TTA: "*" },
  24: { AGA: "S", AGG: "K", TGA: "W" },
  25: { TGA: "G" },
  26: { CTG: "A" },
  29: { TAA: "Y", TAG: "Y" },
  30: { TAA: "E", TAG: "E" },
  33: { TAA: "Y", TGA: "W", AGA: "S", AGG: "K" },
};
export const TABLE_IDS = Object.keys(TABLE_DIFF).map(Number);

/** Start codons used by the ORF finder when alternative starts are allowed. */
const ALT_STARTS: Record<number, string[]> = {
  1: ["ATG", "TTG", "CTG"],
  2: ["ATG", "ATT", "ATC", "ATA", "GTG"],
  4: ["ATG", "TTA", "TTG", "CTG", "ATT", "ATC", "ATA", "GTG"],
  5: ["ATG", "TTG", "ATT", "ATC", "ATA", "GTG"],
  11: ["ATG", "TTG", "CTG", "ATT", "ATC", "ATA", "GTG"],
};

export type Code = Map<string, string>;
const codeCache = new Map<number, Code>();
export function geneticCode(id: number): Code {
  const hit = codeCache.get(id);
  if (hit) return hit;
  const m: Code = new Map();
  let i = 0;
  for (const a of BASES) for (const b of BASES) for (const c of BASES) m.set(a + b + c, STANDARD[i++]);
  for (const [k, v] of Object.entries(TABLE_DIFF[id] ?? {})) m.set(k, v);
  codeCache.set(id, m);
  return m;
}
export const startCodons = (id: number, alt: boolean) => (alt ? (ALT_STARTS[id] ?? ["ATG"]) : ["ATG"]);

const EXPAND: Record<string, string> = { A: "A", C: "C", G: "G", T: "T", R: "AG", Y: "CT", S: "CG", W: "AT", K: "GT", M: "AC", B: "CGT", D: "AGT", H: "ACT", V: "ACG", N: "ACGT" };

/** Amino acid for one codon; ambiguous codons resolve when every expansion agrees, else X. */
export function translateCodon(codon: string, code: Code): string {
  const c = codon.toUpperCase().replace(/U/g, "T");
  const direct = code.get(c);
  if (direct) return direct;
  if (c.length !== 3) return "X";
  const sets = Array.from(c).map((ch) => EXPAND[ch]);
  if (sets.some((s) => !s)) return "X";
  let aa: string | null = null;
  for (const a of sets[0]) for (const b of sets[1]) for (const d of sets[2]) {
    const x = code.get(a + b + d)!;
    if (aa === null) aa = x;
    else if (aa !== x) return "X";
  }
  return aa ?? "X";
}

export function translate(seq: string, codeId = 1, frame = 0): string {
  const code = geneticCode(codeId);
  const s = seq.replace(/[.-]/g, "");
  let out = "";
  for (let i = frame; i + 3 <= s.length; i += 3) out += translateCodon(s.slice(i, i + 3), code);
  return out;
}

export type Frame = { label: string; strand: 1 | -1; offset: number; protein: string };
export function sixFrames(seq: string, codeId = 1): Frame[] {
  const s = seq.replace(/[.-]/g, "");
  const rc = reverseComplement(s);
  const plus: Frame[] = [0, 1, 2].map((o) => ({ label: `+${o + 1}`, strand: 1, offset: o, protein: translate(s, codeId, o) }));
  const minus: Frame[] = [0, 1, 2].map((o) => ({ label: `-${o + 1}`, strand: -1, offset: o, protein: translate(rc, codeId, o) }));
  return [...plus, ...minus];
}

export const THREE: Record<string, string> = { A: "Ala", R: "Arg", N: "Asn", D: "Asp", C: "Cys", Q: "Gln", E: "Glu", G: "Gly", H: "His", I: "Ile", L: "Leu", K: "Lys", M: "Met", F: "Phe", P: "Pro", S: "Ser", T: "Thr", W: "Trp", Y: "Tyr", V: "Val", "*": "Ter", X: "Xaa" };
export const toThree = (p: string) => Array.from(p).map((a) => THREE[a] ?? "Xaa").join("-");

/* ------------------------------------------------------------- ORFs */

export type Orf = { frame: string; strand: 1 | -1; start: number; end: number; nt: number; protein: string; complete: boolean };

/**
 * Open reading frames in all six frames: start codon to the first in-frame stop. Positions are 1-based on
 * the input strand (for minus-strand ORFs, start > end). `partial` also reports ORFs that run off the end.
 */
export function findOrfs(seq: string, o: { codeId: number; minNt: number; altStarts: boolean; nested: boolean; partial: boolean }): Orf[] {
  const s = seq.replace(/[.-]/g, "").toUpperCase().replace(/U/g, "T");
  const n = s.length;
  const code = geneticCode(o.codeId);
  const starts = new Set(startCodons(o.codeId, o.altStarts));
  const out: Orf[] = [];
  for (const strand of [1, -1] as const) {
    const t = strand === 1 ? s : reverseComplement(s);
    for (let f = 0; f < 3; f++) {
      let open: number[] = [];
      for (let i = f; i + 3 <= n; i += 3) {
        const cod = t.slice(i, i + 3);
        const aa = translateCodon(cod, code);
        if (starts.has(cod) && (o.nested || open.length === 0)) open.push(i);
        if (aa === "*" && open.length) {
          for (const st of open) push(st, i + 3, true, t, strand, f);
          open = [];
        }
      }
      if (o.partial) for (const st of open) push(st, f + Math.floor((n - f) / 3) * 3, false, t, strand, f);
    }
  }
  function push(st: number, en: number, complete: boolean, t: string, strand: 1 | -1, f: number) {
    const nt = en - st;
    if (nt < o.minNt) return;
    let protein = "";
    for (let i = st; i + 3 <= en; i += 3) protein += translateCodon(t.slice(i, i + 3), code);
    // Start codons always encode Met at the start of a protein, whatever the table says.
    protein = "M" + protein.slice(1);
    const start = strand === 1 ? st + 1 : n - st;
    const end = strand === 1 ? en : n - en + 1;
    out.push({ frame: `${strand === 1 ? "+" : "-"}${f + 1}`, strand, start, end, nt, protein, complete });
  }
  return out.sort((a, b) => b.nt - a.nt);
}

/* ------------------------------------------------------------- composition */

export type Composition = { length: number; counts: Record<string, number>; gc: number; at: number; gcSkew: number; other: number };
export function composition(seq: string): Composition {
  const counts: Record<string, number> = {};
  for (const ch of seq.toUpperCase()) counts[ch] = (counts[ch] ?? 0) + 1;
  const g = counts.G ?? 0,
    c = counts.C ?? 0,
    a = counts.A ?? 0,
    t = (counts.T ?? 0) + (counts.U ?? 0),
    s = counts.S ?? 0,
    w = counts.W ?? 0;
  const def = g + c + a + t + s + w;
  const other = seq.length - def - (counts["-"] ?? 0) - (counts["."] ?? 0);
  return { length: seq.replace(/[.-]/g, "").length, counts, gc: def ? ((g + c + s) / def) * 100 : 0, at: def ? ((a + t + w) / def) * 100 : 0, gcSkew: g + c ? (g - c) / (g + c) : 0, other };
}

/** Molecular weight (g/mol) of a single strand or of the double strand (sum of both strands). */
export function molecularWeight(seq: string, kind: "ssDNA" | "dsDNA" | "ssRNA"): number {
  const k = composition(seq).counts;
  const A = k.A ?? 0,
    C = k.C ?? 0,
    G = k.G ?? 0,
    T = k.T ?? 0,
    U = k.U ?? 0;
  if (kind === "ssRNA") return A * 329.21 + (U + T) * 306.17 + C * 305.18 + G * 345.21 + 159.0;
  const ss = (a: number, t: number, c: number, g: number) => a * 313.21 + t * 304.2 + c * 289.18 + g * 329.21 - 61.96;
  if (kind === "ssDNA") return ss(A, T + U, C, G);
  return ss(A, T + U, C, G) + ss(T + U, A, G, C);
}

/** Average residue masses (Da) for protein molecular weight. */
const AA_MASS: Record<string, number> = { A: 71.0788, R: 156.1875, N: 114.1038, D: 115.0886, C: 103.1388, E: 129.1155, Q: 128.1307, G: 57.0519, H: 137.1411, I: 113.1594, L: 113.1594, K: 128.1741, M: 131.1926, F: 147.1766, P: 97.1167, S: 87.0782, T: 101.1051, W: 186.2132, Y: 163.176, V: 99.1326 };
export function proteinWeight(p: string): number {
  let m = 18.01528;
  for (const a of p.replace(/\*+$/, "")) m += AA_MASS[a] ?? 110;
  return m;
}

/* ------------------------------------------------------------- melting temperature */

const NN: Record<string, [number, number]> = {
  AA: [-7.9, -22.2], TT: [-7.9, -22.2],
  AT: [-7.2, -20.4],
  TA: [-7.2, -21.3],
  CA: [-8.5, -22.7], TG: [-8.5, -22.7],
  GT: [-8.4, -22.4], AC: [-8.4, -22.4],
  CT: [-7.8, -21.0], AG: [-7.8, -21.0],
  GA: [-8.2, -22.2], TC: [-8.2, -22.2],
  CG: [-10.6, -27.2],
  GC: [-9.8, -24.4],
  GG: [-8.0, -19.9], CC: [-8.0, -19.9],
};

export type Tm = { basic: number; salt: number; nn: number | null; dH: number | null; dS: number | null };

/**
 * Melting temperature (deg C) of an oligo against its perfect complement.
 * basic: Wallace rule under 14 nt, else 64.9 + 41(GC - 16.4)/N. salt: adds 16.6 log10[Na+].
 * nn: SantaLucia (1998) unified nearest-neighbour, salt-corrected entropy, primer concentration in nM.
 */
export function meltingTemp(seq: string, naMM = 50, primerNM = 250): Tm {
  const s = seq.toUpperCase().replace(/U/g, "T").replace(/[^ACGT]/g, "");
  const n = s.length;
  const gc = (s.match(/[GC]/g) ?? []).length;
  const at = n - gc;
  const basic = n < 14 ? 2 * at + 4 * gc : 64.9 + (41 * (gc - 16.4)) / n;
  const na = naMM / 1000;
  const salt = n < 14 ? basic + 16.6 * Math.log10(na / 0.05) : 81.5 + 16.6 * Math.log10(na) + 0.41 * ((gc / n) * 100) - 600 / n;
  if (n < 2) return { basic, salt, nn: null, dH: null, dS: null };
  let dH = 0,
    dS = 0;
  for (let i = 0; i + 1 < n; i++) {
    const [h, e] = NN[s.slice(i, i + 2)];
    dH += h;
    dS += e;
  }
  for (const end of [s[0], s[n - 1]]) {
    if (end === "G" || end === "C") {
      dH += 0.1;
      dS += -2.8;
    } else {
      dH += 2.3;
      dS += 4.1;
    }
  }
  const selfComp = s === reverseComplement(s);
  if (selfComp) dS += -1.4;
  dS += 0.368 * (n - 1) * Math.log(na);
  const ct = primerNM * 1e-9;
  const R = 1.9872;
  const nn = (dH * 1000) / (dS + R * Math.log(selfComp ? ct : ct / 4)) - 273.15;
  return { basic, salt, nn, dH, dS };
}

/* ------------------------------------------------------------- codon usage */

export type CodonRow = { codon: string; aa: string; count: number; perThousand: number; fraction: number };
export function codonUsage(seq: string, codeId = 1, frame = 0): { rows: CodonRow[]; total: number } {
  const code = geneticCode(codeId);
  const s = seq.toUpperCase().replace(/U/g, "T").replace(/[.-]/g, "");
  const counts = new Map<string, number>();
  let total = 0;
  for (let i = frame; i + 3 <= s.length; i += 3) {
    const c = s.slice(i, i + 3);
    if (!code.has(c)) continue;
    counts.set(c, (counts.get(c) ?? 0) + 1);
    total++;
  }
  const byAa = new Map<string, number>();
  for (const [c, n] of counts) byAa.set(code.get(c)!, (byAa.get(code.get(c)!) ?? 0) + n);
  const rows: CodonRow[] = [];
  for (const [c, aa] of code) {
    const n = counts.get(c) ?? 0;
    rows.push({ codon: c, aa, count: n, perThousand: total ? (n / total) * 1000 : 0, fraction: byAa.get(aa) ? n / byAa.get(aa)! : 0 });
  }
  return { rows, total };
}

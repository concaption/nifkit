// Islamic inheritance (fara'id) for the common heirs, with the points where the four Sunni schools differ
// exposed as a choice. Pure function: no rulings beyond the textbook rules it states.
//
//   const r = distribute({ ...NO_HEIRS, wives: 1, mother: 1, sons: 1, daughters: 2 }, { school: "hanafi", raddMS: true });
//   r.rows      // [{ key: "wives", share: 1/8, each: 1/8, basis: "eighth" }, ...]
//   r.base      // the common denominator (after tashih) and r.rows[i].units per person
//
// Covered: spouses, parents, paternal grandfather, both grandmothers (mother's mother, father's mother),
// children and a son's children, full / paternal / maternal siblings, and the agnatic line down to
// paternal cousins. 'Awl, radd, the two 'Umariyya cases, al-Mushtaraka (Himariyya), the grandfather
// with siblings by Zayd's doctrine (with mu'adda) and al-Akdariyya.
// School differences handled:
//   - Grandfather with full or paternal siblings: Hanafi (Abu Hanifa) gives siblings nothing; Maliki,
//     Shafi'i and Hanbali follow Zayd ibn Thabit (best of sharing, a third, or a sixth).
//   - Mushtaraka: Maliki and Shafi'i let full siblings share the maternal siblings' third; Hanafi and
//     Hanbali do not.
//   - Radd: Hanafi and Hanbali return a surplus to the sharers (not spouses). Classical Maliki and
//     Shafi'i send it to the public treasury; later scholars of both allow radd when there is none (raddMS).
//   - Father's mother with the father: Hanbali lets her inherit; the other schools exclude her.
// Distant kindred (dhawu al-arham) are not computed: any surplus with no heir is reported as unallocated.
import { ONE, ZERO, add, cmp, div, isZero, lcm, max, mul, q, sub, sum, type Q } from "./rational";

export const HEIR_KEYS = [
  "husband", "wives", "father", "mother", "grandfather", "gmPaternal", "gmMaternal",
  "sons", "daughters", "grandsons", "granddaughters",
  "fullBrothers", "fullSisters", "patBrothers", "patSisters", "matBrothers", "matSisters",
  "fullNephews", "patNephews", "fullUncles", "patUncles", "fullCousins", "patCousins",
] as const;
export type HeirKey = (typeof HEIR_KEYS)[number];
export type Heirs = Record<HeirKey, number>;
export const NO_HEIRS = Object.fromEntries(HEIR_KEYS.map((k) => [k, 0])) as Heirs;
/** Heirs that can only be one person (or none). */
export const SINGLE: HeirKey[] = ["husband", "father", "mother", "grandfather", "gmPaternal", "gmMaternal"];
export const FEMALE: HeirKey[] = ["wives", "mother", "gmPaternal", "gmMaternal", "daughters", "granddaughters", "fullSisters", "patSisters", "matSisters"];

export type School = "hanafi" | "maliki" | "shafii" | "hanbali";
export type Options = { school: School; /** Maliki / Shafi'i only: allow radd when there is no public treasury (later scholars). */ raddMS: boolean };

export type Basis =
  | "half" | "quarter" | "eighth" | "third" | "sixth" | "twoThirds"
  | "thirdOfRest" | "residue" | "sixthAndResidue" | "residueWithDaughters"
  | "gfShare" | "gfThird" | "gfThirdOfRest" | "gfSixth" | "siblingsWithGf"
  | "mushtaraka" | "akdariyya" | "none";
export type Exclusion = HeirKey | "daughters2" | "fullSisters2" | "fullSisterResidue" | "nearerAgnate" | "descendants";

export type Row = {
  key: HeirKey;
  count: number;
  /** Share of the whole estate for the group (after 'awl / radd). */
  share: Q;
  each: Q;
  /** Share before 'awl or radd (what the rule gives). */
  nominal: Q;
  basis: Basis;
  excludedBy?: Exclusion;
  /** Units per person over `base`. */
  units: number;
};
export type Case = "umariyya" | "awl" | "radd" | "raddClassical" | "mushtaraka" | "akdariyya" | "gfSiblings" | "muadda" | "unallocated" | "noHeirs" | "residueZero";
export type Result = { rows: Row[]; base: number; cases: Case[]; unallocated: Q; fixedTotal: Q };

const AGNATES: HeirKey[] = ["fullNephews", "patNephews", "fullUncles", "patUncles", "fullCousins", "patCousins"];

export function distribute(input: Heirs, o: Options): Result {
  const h = { ...NO_HEIRS };
  for (const k of HEIR_KEYS) h[k] = Math.max(0, Math.floor(input[k] || 0));
  for (const k of SINGLE) h[k] = Math.min(1, h[k]);
  h.wives = Math.min(4, h.wives);
  if (h.husband) h.wives = 0; // the deceased is a woman

  const fixed = new Map<HeirKey, { share: Q; basis: Basis }>();
  const excl = new Map<HeirKey, Exclusion>();
  const cases: Case[] = [];
  const nonHanafi = o.school !== "hanafi";

  // ---- Exclusions (hajb) that do not depend on the residue ----
  if (h.father) excl.set("grandfather", "father");
  if (h.mother) excl.set("gmPaternal", "mother"), excl.set("gmMaternal", "mother");
  else if (h.father && o.school !== "hanbali") excl.set("gmPaternal", "father");
  if (h.sons) excl.set("grandsons", "sons"), excl.set("granddaughters", "sons");
  else if (h.daughters >= 2 && !h.grandsons) excl.set("granddaughters", "daughters2");
  const on = (k: HeirKey) => h[k] > 0 && !excl.has(k);

  const gf = on("grandfather");
  const maleDesc = h.sons + h.grandsons > 0;
  const femDesc = on("daughters") || on("granddaughters");
  const desc = maleDesc || femDesc;
  const siblingsRaw = h.fullBrothers + h.fullSisters + h.patBrothers + h.patSisters + h.matBrothers + h.matSisters;

  // Full and paternal siblings: out with a son, a son's son or the father; Hanafi also with the grandfather.
  const sibBlock: HeirKey | null = h.sons ? "sons" : h.grandsons ? "grandsons" : h.father ? "father" : gf && !nonHanafi ? "grandfather" : null;
  if (sibBlock) for (const k of ["fullBrothers", "fullSisters", "patBrothers", "patSisters"] as HeirKey[]) if (h[k]) excl.set(k, sibBlock);
  // Maternal siblings: out with any descendant, the father or the grandfather.
  const matBlock: Exclusion | null = desc ? "descendants" : h.father ? "father" : gf ? "grandfather" : null;
  if (matBlock) for (const k of ["matBrothers", "matSisters"] as HeirKey[]) if (h[k]) excl.set(k, matBlock);

  const gfWithSiblings = gf && nonHanafi && !maleDesc && (on("fullBrothers") || on("fullSisters") || on("patBrothers") || on("patSisters"));
  if (gfWithSiblings) cases.push("gfSiblings");

  // ---- Fixed shares (furud) ----
  if (h.husband) fixed.set("husband", desc ? { share: q(1, 4), basis: "quarter" } : { share: q(1, 2), basis: "half" });
  if (h.wives) fixed.set("wives", desc ? { share: q(1, 8), basis: "eighth" } : { share: q(1, 4), basis: "quarter" });
  const spouse = fixed.get("husband")?.share ?? fixed.get("wives")?.share ?? ZERO;
  if (h.mother) {
    if (desc || siblingsRaw >= 2) fixed.set("mother", { share: q(1, 6), basis: "sixth" });
    else if (h.father && (h.husband || h.wives)) {
      fixed.set("mother", { share: div(sub(ONE, spouse), q(3)), basis: "thirdOfRest" });
      cases.push("umariyya");
    } else fixed.set("mother", { share: q(1, 3), basis: "third" });
  }
  const gms = (["gmPaternal", "gmMaternal"] as HeirKey[]).filter(on);
  for (const k of gms) fixed.set(k, { share: q(1, 6 * gms.length), basis: "sixth" });
  if (h.father && desc) fixed.set("father", { share: q(1, 6), basis: maleDesc ? "sixth" : "sixthAndResidue" });
  if (gf && desc && !gfWithSiblings) fixed.set("grandfather", { share: q(1, 6), basis: maleDesc ? "sixth" : "sixthAndResidue" });
  if (h.daughters && !h.sons) fixed.set("daughters", h.daughters === 1 ? { share: q(1, 2), basis: "half" } : { share: q(2, 3), basis: "twoThirds" });
  if (on("granddaughters") && !h.grandsons) {
    if (!h.daughters) fixed.set("granddaughters", h.granddaughters === 1 ? { share: q(1, 2), basis: "half" } : { share: q(2, 3), basis: "twoThirds" });
    else if (h.daughters === 1) fixed.set("granddaughters", { share: q(1, 6), basis: "sixth" });
  }
  const mat = (on("matBrothers") ? h.matBrothers : 0) + (on("matSisters") ? h.matSisters : 0);
  if (mat) {
    const total = mat === 1 ? q(1, 6) : q(1, 3);
    for (const k of ["matBrothers", "matSisters"] as HeirKey[]) if (on(k)) fixed.set(k, { share: mul(total, q(h[k], mat)), basis: mat === 1 ? "sixth" : "third" });
  }
  // Sisters take fixed shares only with no brother of their kind, no female descendant and (outside Hanafi) no grandfather.
  let fullSisterResidue = false;
  let patSisterResidue = false;
  if (on("fullSisters") && !h.fullBrothers && !gfWithSiblings) {
    if (femDesc) fullSisterResidue = true;
    else fixed.set("fullSisters", h.fullSisters === 1 ? { share: q(1, 2), basis: "half" } : { share: q(2, 3), basis: "twoThirds" });
  }
  if (fullSisterResidue) for (const k of ["patBrothers", "patSisters"] as HeirKey[]) if (h[k] && !excl.has(k)) excl.set(k, "fullSisterResidue");
  if (on("fullBrothers")) for (const k of ["patBrothers", "patSisters"] as HeirKey[]) if (h[k] && !excl.has(k) && !gfWithSiblings) excl.set(k, "fullBrothers");
  if (on("patSisters") && !h.patBrothers && !gfWithSiblings) {
    if (femDesc && !on("fullSisters")) patSisterResidue = true;
    else if (!femDesc) {
      if (!on("fullSisters")) fixed.set("patSisters", h.patSisters === 1 ? { share: q(1, 2), basis: "half" } : { share: q(2, 3), basis: "twoThirds" });
      else if (h.fullSisters === 1) fixed.set("patSisters", { share: q(1, 6), basis: "sixth" });
      else excl.set("patSisters", "fullSisters2");
    }
  }

  // ---- Residuaries ('asaba), nearest first ----
  type Group = { keys: HeirKey[]; basis: Basis };
  const groups: Group[] = [];
  if (h.sons) groups.push({ keys: ["sons", "daughters"], basis: "residue" });
  if (on("grandsons")) groups.push({ keys: ["grandsons", "granddaughters"], basis: "residue" });
  if (h.father) groups.push({ keys: ["father"], basis: desc ? "sixthAndResidue" : "residue" });
  if (gf && !gfWithSiblings) groups.push({ keys: ["grandfather"], basis: desc ? "sixthAndResidue" : "residue" });
  if (!gfWithSiblings) {
    if (on("fullBrothers")) groups.push({ keys: ["fullBrothers", "fullSisters"], basis: "residue" });
    if (fullSisterResidue) groups.push({ keys: ["fullSisters"], basis: "residueWithDaughters" });
    if (on("patBrothers")) groups.push({ keys: ["patBrothers", "patSisters"], basis: "residue" });
    if (patSisterResidue) groups.push({ keys: ["patSisters"], basis: "residueWithDaughters" });
  }
  for (const k of AGNATES) if (h[k]) groups.push({ keys: [k], basis: "residue" });
  const resid = gfWithSiblings ? null : (groups[0] ?? null);
  // Everyone in a later group is excluded by the nearer residuary (unless they also hold a fixed share).
  if (resid) {
    for (const g of groups.slice(1))
      for (const k of g.keys) if (h[k] && !fixed.has(k) && !excl.has(k)) excl.set(k, AGNATES.includes(resid.keys[0]) && AGNATES.includes(k) ? "nearerAgnate" : resid.keys[0]);
  }
  if (gfWithSiblings) for (const k of AGNATES) if (h[k]) excl.set(k, "grandfather");

  // ---- Shares ----
  const out = new Map<HeirKey, { share: Q; basis: Basis }>();
  for (const [k, v] of fixed) out.set(k, { ...v });
  const fixedTotal = sum([...fixed.values()].map((v) => v.share));
  let rest = sub(ONE, fixedTotal);

  if (gfWithSiblings) grandfatherWithSiblings(h, on, out, rest, fixedTotal, cases);
  else if (resid) {
    const pos = cmp(rest, ZERO) > 0 ? rest : ZERO;
    const w = (k: HeirKey) => (FEMALE.includes(k) && resid.keys.length > 1 ? 1 : 2);
    const units = resid.keys.reduce((a, k) => a + (on(k) ? h[k] * w(k) : 0), 0);
    for (const k of resid.keys) {
      if (!on(k)) continue;
      const part = units ? mul(pos, q(h[k] * w(k), units)) : ZERO;
      const prev = out.get(k);
      out.set(k, { share: prev ? add(prev.share, part) : part, basis: prev && resid.keys.length === 1 ? prev.basis : resid.basis });
    }
    if (isZero(pos) && resid.keys.some((k) => !fixed.has(k))) cases.push("residueZero");
    rest = ZERO;
  }

  // Mushtaraka: husband, mother or grandmother, two or more maternal siblings and full brothers left with nothing.
  if (
    (o.school === "maliki" || o.school === "shafii") && h.husband && (out.has("mother") || gms.length) && mat >= 2 &&
    on("fullBrothers") && resid?.keys[0] === "fullBrothers" && cmp(fixedTotal, ONE) >= 0
  ) {
    const heads = mat + h.fullBrothers + (on("fullSisters") ? h.fullSisters : 0);
    const third = q(1, 3);
    for (const k of ["matBrothers", "matSisters", "fullBrothers", "fullSisters"] as HeirKey[])
      if (on(k)) out.set(k, { share: mul(third, q(h[k], heads)), basis: "mushtaraka" });
    cases.push("mushtaraka");
    if (cases.includes("residueZero")) cases.splice(cases.indexOf("residueZero"), 1);
  }

  // 'Awl: fixed shares above the whole estate are reduced in proportion.
  const nominal = new Map([...out].map(([k, v]) => [k, v.share]));
  let total = sum([...out.values()].map((v) => v.share));
  if (cmp(total, ONE) > 0) {
    for (const v of out.values()) v.share = div(v.share, total);
    cases.push("awl");
    total = ONE;
  }
  // Radd: a surplus with no residuary goes back to the sharers other than the spouses.
  let unallocated = sub(ONE, total);
  if (cmp(unallocated, ZERO) > 0) {
    const takers = [...out.keys()].filter((k) => k !== "husband" && k !== "wives" && cmp(out.get(k)!.share, ZERO) > 0);
    const allowed = o.school === "hanafi" || o.school === "hanbali" || o.raddMS;
    if (takers.length && allowed) {
      const pool = sum(takers.map((k) => out.get(k)!.share));
      for (const k of takers) out.get(k)!.share = add(out.get(k)!.share, mul(unallocated, div(out.get(k)!.share, pool)));
      cases.push("radd");
      unallocated = ZERO;
    } else {
      if (takers.length) cases.push("raddClassical");
      cases.push(out.size ? "unallocated" : "noHeirs");
    }
  }

  // ---- Rows and tashih (whole units per person) ----
  const rows: Row[] = [];
  for (const k of HEIR_KEYS) {
    if (!h[k]) continue;
    const v = out.get(k);
    const ex = excl.get(k);
    const share = v ? v.share : ZERO;
    rows.push({
      key: k,
      count: h[k],
      share,
      each: v ? div(share, q(h[k])) : ZERO,
      nominal: nominal.get(k) ?? ZERO,
      basis: v ? v.basis : "none",
      excludedBy: v ? undefined : (ex ?? "nearerAgnate"),
      units: 0,
    });
  }
  let base = unallocated.d;
  for (const r of rows) if (r.each.n) base = lcm(base, r.each.d);
  for (const r of rows) r.units = (r.each.n * base) / r.each.d;
  return { rows, base, cases, unallocated, fixedTotal };
}

/**
 * Zayd ibn Thabit's doctrine for the grandfather with full or paternal siblings (Maliki, Shafi'i, Hanbali).
 * Siblings count as heads (brother 2, sister 1, grandfather 2). With no other sharers the grandfather takes
 * the better of sharing or a third of the estate; with sharers, the best of sharing the rest, a third of
 * the rest, or a sixth of the estate. Paternal siblings are counted against him beside full siblings
 * (mu'adda) and then hand their part to the full siblings, except that a single full sister keeps only
 * up to a half. Al-Akdariyya (husband, mother, grandfather, one sister) is the one case where the sister
 * gets a fixed half.
 */
function grandfatherWithSiblings(h: Heirs, on: (k: HeirKey) => boolean, out: Map<HeirKey, { share: Q; basis: Basis }>, rest: Q, sharers: Q, cases: Case[]) {
  const fB = on("fullBrothers") ? h.fullBrothers : 0;
  const fS = on("fullSisters") ? h.fullSisters : 0;
  const pB = on("patBrothers") ? h.patBrothers : 0;
  const pS = on("patSisters") ? h.patSisters : 0;
  const onlySister = !fB && !pB && fS + pS === 1;
  const sisterKey: HeirKey = fS ? "fullSisters" : "patSisters";

  // Al-Akdariyya.
  if (onlySister && h.husband && out.get("mother")?.basis === "third" && out.size === 2) {
    const pool = add(q(1, 6), q(1, 2)); // grandfather 1/6 + sister 1/2, then 'awl and 2:1 between them
    out.set("grandfather", { share: mul(pool, q(2, 3)), basis: "akdariyya" });
    out.set(sisterKey, { share: mul(pool, q(1, 3)), basis: "akdariyya" });
    cases.push("akdariyya");
    return;
  }

  const units = 2 * (fB + pB) + fS + pS;
  const pos = cmp(rest, ZERO) > 0 ? rest : ZERO;
  const share = mul(pos, q(2, 2 + units));
  const opts: { v: Q; b: Basis }[] = [{ v: share, b: "gfShare" }];
  if (isZero(sharers)) opts.push({ v: q(1, 3), b: "gfThird" });
  else opts.push({ v: div(pos, q(3)), b: "gfThirdOfRest" }, { v: q(1, 6), b: "gfSixth" });
  const best = opts.reduce((m, x) => (cmp(x.v, m.v) > 0 ? x : m));
  const g = max(best.v);
  out.set("grandfather", { share: g, basis: best.b });
  let pool = sub(pos, g);
  if (cmp(pool, ZERO) <= 0) {
    for (const k of ["fullBrothers", "fullSisters", "patBrothers", "patSisters"] as HeirKey[]) if (on(k)) out.set(k, { share: ZERO, basis: "siblingsWithGf" });
    return;
  }
  const split = (keys: [HeirKey, HeirKey], amount: Q) => {
    const u = 2 * (on(keys[0]) ? h[keys[0]] : 0) + (on(keys[1]) ? h[keys[1]] : 0);
    for (const [i, k] of keys.entries()) if (on(k)) out.set(k, { share: u ? mul(amount, q(h[k] * (i === 0 ? 2 : 1), u)) : ZERO, basis: "siblingsWithGf" });
  };
  if (fB || fS) {
    if (pB || pS) cases.push("muadda");
    if (fB) {
      split(["fullBrothers", "fullSisters"], pool);
      for (const k of ["patBrothers", "patSisters"] as HeirKey[]) if (on(k)) out.set(k, { share: ZERO, basis: "siblingsWithGf" });
    } else {
      const cap = fS === 1 ? q(1, 2) : q(2, 3);
      const takes = pB || pS ? (cmp(pool, cap) > 0 ? cap : pool) : pool;
      out.set("fullSisters", { share: takes, basis: "siblingsWithGf" });
      pool = sub(pool, takes);
      split(["patBrothers", "patSisters"], pool);
    }
  } else split(["patBrothers", "patSisters"], pool);
}

/** Net estate after funeral costs, debts and a bequest (capped at a third of what remains after debts). */
export function netEstate(gross: number, funeral: number, debts: number, bequest: number) {
  const afterDebts = Math.max(0, gross - funeral - debts);
  const will = Math.min(Math.max(0, bequest), afterDebts / 3);
  return { afterDebts, will, capped: bequest > afterDebts / 3 + 1e-9, net: afterDebts - will };
}

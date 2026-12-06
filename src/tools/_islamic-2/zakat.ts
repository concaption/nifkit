// Zakat on wealth: assets minus deductible debts, compared with the nisab (85 g of gold or 595 g of silver,
// the user's choice), then 2.5% for a lunar (hawl) year or about 2.577% for a solar year.
// Prices always come from the user: no stale hard-coded rates and no network call.
export const NISAB_GOLD_G = 85;
export const NISAB_SILVER_G = 595;
export const RATE_LUNAR = 0.025;
/** 2.5% scaled by 365.2425 / 354.367 for people who count their year in Gregorian dates. */
export const RATE_SOLAR = 0.025 * (365.2425 / 354.367);
export const KARATS = [24, 22, 21, 18, 14] as const;

export type ZakatInput = {
  cash: number;
  bank: number;
  /** Grams of gold per karat. */
  gold: Partial<Record<number, number>>;
  /** Grams of gold that is jewellery for personal use (counted only when includeJewellery). */
  jewellery: number;
  jewelleryKarat: number;
  silver: number;
  investments: number;
  business: number;
  receivables: number;
  other: number;
  debts: number;
  goldPrice: number; // per gram of 24 karat
  silverPrice: number; // per gram of pure silver
  nisab: "gold" | "silver";
  includeJewellery: boolean;
  solar: boolean;
};

export function zakat(i: ZakatInput) {
  const purity = (k: number) => k / 24;
  const goldGrams = Object.entries(i.gold).reduce((a, [k, g]) => a + (g || 0) * purity(+k), 0) + (i.includeJewellery ? i.jewellery * purity(i.jewelleryKarat) : 0);
  const goldValue = goldGrams * i.goldPrice;
  const silverValue = i.silver * i.silverPrice;
  const assets = i.cash + i.bank + goldValue + silverValue + i.investments + i.business + i.receivables + i.other;
  const net = Math.max(0, assets - i.debts);
  const nisab = i.nisab === "gold" ? NISAB_GOLD_G * i.goldPrice : NISAB_SILVER_G * i.silverPrice;
  const priced = i.nisab === "gold" ? i.goldPrice > 0 : i.silverPrice > 0;
  const due = priced && net >= nisab && net > 0;
  const rate = i.solar ? RATE_SOLAR : RATE_LUNAR;
  return { goldGrams, goldValue, silverValue, assets, net, nisab, priced, due, rate, zakat: due ? net * rate : 0 };
}

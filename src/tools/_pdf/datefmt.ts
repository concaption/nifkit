// Date formats for stamping. "locale" formats use the visitor's language via Intl.
export const DATE_FORMATS = ["YYYY-MM-DD", "DD/MM/YYYY", "MM/DD/YYYY", "DD.MM.YYYY", "D MMMM YYYY", "MMMM D, YYYY", "long", "short"] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];

export function formatDate(d: Date, f: string, locale?: string) {
  const p = (n: number) => String(n).padStart(2, "0");
  const month = d.toLocaleString(locale, { month: "long" });
  switch (f) {
    case "long":
      return d.toLocaleDateString(locale, { year: "numeric", month: "long", day: "numeric" });
    case "short":
      return d.toLocaleDateString(locale);
    case "DD/MM/YYYY":
      return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
    case "MM/DD/YYYY":
      return `${p(d.getMonth() + 1)}/${p(d.getDate())}/${d.getFullYear()}`;
    case "DD.MM.YYYY":
      return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`;
    case "D MMMM YYYY":
      return `${d.getDate()} ${month} ${d.getFullYear()}`;
    case "MMMM D, YYYY":
      return `${month} ${d.getDate()}, ${d.getFullYear()}`;
    default:
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
}

export function formatTime(d: Date) {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** "2026-12-03" -> local Date */
export function parseInputDate(s: string) {
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date();
}

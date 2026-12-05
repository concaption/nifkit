// Parse pasted timesheet rows (CSV, TSV or semicolons, e.g. copied from a spreadsheet).
// Accepted shapes per line:
//   date, description, hours[, rate]
//   date, description, start, end[, rate]      (times like 09:00, 9:30am)
//   description, hours[, rate]
// Hours may be decimal (1.5) or h:mm (1:30). A header row is skipped.

export type SheetRow = { date: string; desc: string; hours: number; rate?: string };

function toIso(s: string): string | null {
  const v = s.trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(v);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(v);
  if (m) {
    const y = m[3].length === 2 ? "20" + m[3] : m[3];
    // Ambiguous d/m vs m/d: if the first part is over 12 it is the day; otherwise assume month first.
    const [mo, d] = Number(m[1]) > 12 ? [m[2], m[1]] : [m[1], m[2]];
    return `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }
  return null;
}

/** Minutes since midnight for "9:30", "09:30", "9:30pm", "21:15". */
function toMinutes(s: string): number | null {
  const m = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(s.trim());
  if (!m || (!m[2] && !m[3])) return null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  if (m[3]) {
    const pm = m[3].toLowerCase() === "pm";
    if (h === 12) h = pm ? 12 : 0;
    else if (pm) h += 12;
  }
  if (h > 24 || min > 59) return null;
  return h * 60 + min;
}

function toHours(s: string): number | null {
  const v = s.trim().replace(",", ".");
  const hm = /^(\d+):(\d{1,2})$/.exec(v);
  if (hm) return Number(hm[1]) + Number(hm[2]) / 60;
  const h = /^(\d+(?:\.\d+)?)\s*h?$/i.exec(v);
  return h ? Number(h[1]) : null;
}

export function parseTimesheet(text: string): SheetRow[] {
  const rows: SheetRow[] = [];
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const sep = raw.includes("\t") ? "\t" : raw.includes(";") ? ";" : ",";
    const parts = raw.split(sep).map((x) => x.trim().replace(/^"|"$/g, ""));
    let date = "";
    let rest = parts;
    const iso = toIso(parts[0] ?? "");
    if (iso) {
      date = iso;
      rest = parts.slice(1);
    }
    if (rest.length < 2) continue;
    const desc = rest[0];
    const a = toMinutes(rest[1] ?? ""),
      b = toMinutes(rest[2] ?? "");
    let hours: number | null = null;
    let rate: string | undefined;
    if (a != null && b != null) {
      let d = b - a;
      if (d < 0) d += 24 * 60; // past midnight
      hours = Math.round((d / 60) * 100) / 100;
      rate = rest[3];
    } else {
      hours = toHours(rest[1]);
      rate = rest[2];
    }
    if (hours == null || !Number.isFinite(hours)) continue; // header or junk
    rows.push({ date, desc, hours: Math.round(hours * 100) / 100, rate: rate && /\d/.test(rate) ? rate.replace(/[^\d.,-]/g, "") : undefined });
  }
  return rows;
}

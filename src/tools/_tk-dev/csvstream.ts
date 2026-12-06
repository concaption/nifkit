// Incremental RFC 4180 CSV parser for the csv-viewer worker: feed it text chunks of any size (quotes and CRLF
// may straddle chunk ends), get complete rows back. Blank lines are skipped. Pure, unit-checked in node.

export class CsvStream {
  private cell = "";
  private row: string[] = [];
  private q = false;
  private afterQuote = false;
  private pendingCR = false;
  private rows: string[][] = [];
  constructor(private delim: string) {}

  /** Parse one chunk; returns the rows it completed. */
  push(text: string): string[][] {
    const d = this.delim;
    const single = d.length === 1;
    let i = 0;
    const n = text.length;
    if (this.pendingCR) {
      this.pendingCR = false;
      if (text[0] === "\n") i = 1;
    }
    let cell = this.cell;
    while (i < n) {
      const ch = text[i];
      if (this.q) {
        // Fast path: copy up to the next quote.
        const k = text.indexOf('"', i);
        if (k < 0) {
          cell += text.slice(i);
          i = n;
          break;
        }
        cell += text.slice(i, k);
        if (k + 1 >= n) {
          // A quote at the very end of a chunk: it closes or escapes, decided by the next chunk.
          this.q = false;
          this.afterQuote = true;
          i = n;
          break;
        }
        if (text[k + 1] === '"') {
          cell += '"';
          i = k + 2;
        } else {
          this.q = false;
          i = k + 1;
        }
        continue;
      }
      if (this.afterQuote) {
        this.afterQuote = false;
        if (ch === '"') {
          cell += '"';
          this.q = true;
          i++;
          continue;
        }
      }
      if (ch === '"' && cell === "") {
        this.q = true;
        i++;
      } else if (single ? ch === d : text.startsWith(d, i)) {
        this.row.push(cell);
        cell = "";
        i += d.length;
      } else if (ch === "\n" || ch === "\r") {
        this.row.push(cell);
        cell = "";
        this.endRow();
        if (ch === "\r") {
          if (i + 1 >= n) this.pendingCR = true;
          else if (text[i + 1] === "\n") i++;
        }
        i++;
      } else {
        // Copy a run of plain characters at once.
        let k = i + 1;
        while (k < n) {
          const x = text[k];
          if (x === "\n" || x === "\r" || x === '"' || (single ? x === d : text.startsWith(d, k))) break;
          k++;
        }
        cell += text.slice(i, k);
        i = k;
      }
    }
    this.cell = cell;
    const out = this.rows;
    this.rows = [];
    return out;
  }

  /** Flush the last row (no trailing newline). */
  end(): string[][] {
    if (this.cell !== "" || this.row.length) {
      this.row.push(this.cell);
      this.cell = "";
      this.endRow();
    }
    const out = this.rows;
    this.rows = [];
    return out;
  }

  private endRow() {
    const r = this.row;
    this.row = [];
    if (r.length === 1 && r[0] === "") return;
    this.rows.push(r);
  }
}

/** Guess the delimiter from a text sample: the candidate with the most consistent non-zero count per line. */
export function sniffDelim(sample: string): string {
  const lines: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < sample.length && lines.length < 30; i++) {
    const ch = sample[i];
    if (ch === '"') q = !q;
    if (!q && (ch === "\n" || ch === "\r")) {
      if (cur.trim()) lines.push(cur);
      cur = "";
    } else if (!q) cur += ch;
  }
  if (cur.trim() && lines.length < 30) lines.push(cur);
  let best = ",";
  let bestScore = -1;
  for (const d of [",", "\t", ";", "|"]) {
    const counts = lines.map((l) => l.split(d).length - 1);
    if (!counts.length || counts[0] === 0) continue;
    const same = counts.filter((x) => x === counts[0]).length;
    const score = same * 1000 + counts[0];
    if (score > bestScore) {
      bestScore = score;
      best = d;
    }
  }
  return best;
}

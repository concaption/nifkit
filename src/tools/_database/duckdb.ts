// DuckDB-WASM, loaded from a pinned jsDelivr bundle only when the user starts it.
// Nothing is bundled into the site; the engine runs in a Web Worker.
export const DUCKDB_VERSION = "1.29.0";
const ESM = `https://cdn.jsdelivr.net/npm/@duckdb/duckdb-wasm@${DUCKDB_VERSION}/+esm`;

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Duck = { db: any; conn: any; worker: Worker };

let loading: Promise<Duck> | null = null;

export function loadDuckDb(): Promise<Duck> {
  if (!loading) {
    loading = (async () => {
      const duckdb: any = await import(/* webpackIgnore: true */ ESM as string);
      const bundle = await duckdb.selectBundle(duckdb.getJsDelivrBundles());
      const workerUrl = URL.createObjectURL(new Blob([`importScripts("${bundle.mainWorker}");`], { type: "text/javascript" }));
      const worker = new Worker(workerUrl);
      const db = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), worker);
      await db.instantiate(bundle.mainModule, bundle.pthreadWorker);
      URL.revokeObjectURL(workerUrl);
      const conn = await db.connect();
      return { db, conn, worker };
    })().catch((e) => {
      loading = null;
      throw e;
    });
  }
  return loading;
}

function decimalToString(words: Uint32Array, scale: number): string {
  let v = 0n;
  for (let i = words.length - 1; i >= 0; i--) v = (v << 32n) | BigInt(words[i]);
  const bits = BigInt(words.length * 32);
  if (words[words.length - 1] & 0x80000000) v -= 1n << bits;
  const neg = v < 0n;
  let s = (neg ? -v : v).toString();
  if (scale > 0) {
    s = s.padStart(scale + 1, "0");
    s = s.slice(0, -scale) + "." + s.slice(-scale);
  }
  return (neg ? "-" : "") + s;
}

/** Arrow table -> plain grid (dates as Date, decimals as strings, nested values as JSON-able objects). */
export function arrowToGrid(table: any, maxRows = 200_000): { columns: string[]; rows: unknown[][]; truncated: boolean } {
  const fields: any[] = table.schema.fields;
  const columns = fields.map((f) => String(f.name));
  const kinds = fields.map((f) => String(f.type));
  const n = Math.min(table.numRows, maxRows);
  const cols = fields.map((_, i) => table.getChildAt(i));
  const rows: unknown[][] = [];
  for (let r = 0; r < n; r++) {
    const row: unknown[] = [];
    for (let i = 0; i < cols.length; i++) {
      let v = cols[i]?.get(r);
      const k = kinds[i];
      if (v === null || v === undefined) v = null;
      else if (/^(Timestamp|Date)/.test(k) && (typeof v === "number" || typeof v === "bigint")) v = new Date(Number(v));
      else if (/^Decimal/.test(k) && v instanceof Uint32Array) v = decimalToString(v, fields[i].type.scale ?? 0);
      else if (typeof v === "object" && typeof v.toJSON === "function") v = v.toJSON();
      row.push(v);
    }
    rows.push(row);
  }
  return { columns, rows, truncated: table.numRows > maxRows };
}

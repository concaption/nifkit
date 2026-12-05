// Small helpers shared by the codegen tools.
import { fmt } from "../kit";
import { parseLenientJson } from "./jslit";
import { parseSql, type Table } from "./sql";

/** Parse pasted JSON (or a JS object literal); errors use the tool's `invalidJson` string. */
export function parseJsonInput(s: string, t: Record<string, string>): unknown {
  try {
    return parseLenientJson(s);
  } catch (e) {
    throw new Error(fmt(t.invalidJson, { detail: e instanceof Error ? e.message : String(e) }));
  }
}

export const JSON_ACCEPT = ".json,application/json,text/plain";

/** Parse CREATE TABLE statements; errors use the tool's `noTables` / `invalidSql` strings. */
export function parseSqlInput(s: string, t: Record<string, string>): Table[] {
  let tables: Table[];
  try {
    tables = parseSql(s);
  } catch (e) {
    throw new Error(fmt(t.invalidSql, { detail: e instanceof Error ? e.message : String(e) }));
  }
  if (!tables.length) throw new Error(t.noTables);
  return tables;
}

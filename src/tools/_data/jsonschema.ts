// Infer a JSON Schema (draft 2020-12 or draft-07) from one or more samples.

export type SchemaOpts = {
  draft: "2020-12" | "07";
  required: boolean;
  formats: boolean;
  noExtra: boolean;
  /** Treat a top-level array as several samples of the same item. */
  examples: boolean;
  title?: string;
};

type S = Record<string, unknown>;

const FORMATS: [string, RegExp][] = [
  ["date-time", /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/],
  ["date", /^\d{4}-\d{2}-\d{2}$/],
  ["time", /^\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})?$/],
  ["email", /^[^\s@]+@[^\s@]+\.[^\s@]+$/],
  ["uuid", /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i],
  ["ipv4", /^((25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(25[0-5]|2[0-4]\d|1?\d?\d)$/],
  ["uri", /^[a-z][a-z0-9+.-]*:\/\/[^\s]+$/i],
];

function typeOf(v: unknown) {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  if (typeof v === "number") return Number.isInteger(v) ? "integer" : "number";
  return typeof v;
}

/** Build a schema for a list of values that all live at the same place. */
function infer(values: unknown[], o: SchemaOpts): S {
  if (!values.length) return {};
  const byType = new Map<string, unknown[]>();
  for (const v of values) {
    const ty = typeOf(v);
    byType.set(ty, [...(byType.get(ty) ?? []), v]);
  }
  // integer + number => number
  if (byType.has("integer") && byType.has("number")) {
    byType.set("number", [...byType.get("number")!, ...byType.get("integer")!]);
    byType.delete("integer");
  }
  const variants: S[] = [];
  for (const [ty, vals] of byType) variants.push(forType(ty, vals, o));
  if (variants.length === 1) return variants[0];
  // Simple scalar unions collapse to a type array.
  if (variants.every((v) => Object.keys(v).length === 1 && "type" in v)) return { type: variants.map((v) => v.type) };
  return { anyOf: variants };
}

function forType(ty: string, vals: unknown[], o: SchemaOpts): S {
  if (ty === "object") {
    const objs = vals as Record<string, unknown>[];
    const keys: string[] = [];
    const seen = new Set<string>();
    for (const ob of objs) for (const k of Object.keys(ob)) if (!seen.has(k)) (seen.add(k), keys.push(k));
    const properties: S = {};
    const req: string[] = [];
    for (const k of keys) {
      const present = objs.filter((ob) => Object.prototype.hasOwnProperty.call(ob, k));
      properties[k] = infer(present.map((ob) => ob[k]), o);
      if (present.length === objs.length) req.push(k);
    }
    const s: S = { type: "object", properties };
    if (o.required && req.length) s.required = req;
    if (o.noExtra) s.additionalProperties = false;
    return s;
  }
  if (ty === "array") {
    const items = (vals as unknown[][]).flat();
    const s: S = { type: "array" };
    if (items.length) s.items = infer(items, o);
    return s;
  }
  if (ty === "string" && o.formats) {
    const strs = vals as string[];
    for (const [f, re] of FORMATS) if (strs.length && strs.every((x) => re.test(x))) return { type: "string", format: f };
  }
  return { type: ty };
}

export function inferSchema(data: unknown, o: SchemaOpts): S {
  const head: S = {
    $schema: o.draft === "2020-12" ? "https://json-schema.org/draft/2020-12/schema" : "http://json-schema.org/draft-07/schema#",
  };
  if (o.title) head.title = o.title;
  return { ...head, ...infer([data], o) };
}

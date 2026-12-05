// Generate TypeScript declarations from a JSON sample.

export type TsOpts = {
  root: string;
  style: "interface" | "type";
  exported: boolean;
  readonly: boolean;
  /** Mark keys missing from some objects in an array as optional. */
  optional: boolean;
  /** Use `unknown` instead of `any` for empty arrays and nulls. */
  unknownForEmpty: boolean;
};

type Shape =
  | { k: "prim"; t: string }
  | { k: "arr"; of: Shape }
  | { k: "obj"; fields: Map<string, { shape: Shape; optional: boolean }> }
  | { k: "union"; of: Shape[] }
  | { k: "empty" };

export function pascal(s: string) {
  const w = s
    .replace(/[^A-Za-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((x) => x[0].toUpperCase() + x.slice(1));
  let n = w.join("") || "Item";
  if (/^\d/.test(n)) n = "T" + n;
  return n;
}

function singular(s: string) {
  if (/ies$/i.test(s)) return s.slice(0, -3) + "y";
  if (/(ss|us)$/i.test(s)) return s;
  if (/s$/i.test(s) && s.length > 3) return s.slice(0, -1);
  return s + "Item";
}

function shapeOf(vals: unknown[]): Shape {
  if (!vals.length) return { k: "empty" };
  const prims = new Set<string>();
  const arrs: unknown[][] = [];
  const objs: Record<string, unknown>[] = [];
  for (const v of vals) {
    if (v === null) prims.add("null");
    else if (Array.isArray(v)) arrs.push(v);
    else if (typeof v === "object") objs.push(v as Record<string, unknown>);
    else prims.add(typeof v);
  }
  const parts: Shape[] = [...prims].map((t) => ({ k: "prim", t }));
  if (arrs.length) parts.push({ k: "arr", of: shapeOf(arrs.flat()) });
  if (objs.length) {
    const fields = new Map<string, { shape: Shape; optional: boolean }>();
    const keys: string[] = [];
    for (const o of objs) for (const k of Object.keys(o)) if (!keys.includes(k)) keys.push(k);
    for (const k of keys) {
      const present = objs.filter((o) => Object.prototype.hasOwnProperty.call(o, k));
      fields.set(k, { shape: shapeOf(present.map((o) => o[k])), optional: present.length < objs.length });
    }
    parts.push({ k: "obj", fields });
  }
  return parts.length === 1 ? parts[0] : { k: "union", of: parts };
}

export function jsonToTs(data: unknown, o: TsOpts): string {
  const decls: { name: string; body: string }[] = [];
  const bodies = new Map<string, string>(); // body -> name, to reuse identical shapes
  const used = new Set<string>();
  const unique = (n: string) => {
    let name = n;
    let i = 2;
    while (used.has(name)) name = `${n}${i++}`;
    used.add(name);
    return name;
  };
  const ro = o.readonly ? "readonly " : "";
  const any = o.unknownForEmpty ? "unknown" : "any";
  const key = (k: string) => (/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k));

  const render = (s: Shape, hint: string): string => {
    switch (s.k) {
      case "empty":
        return any;
      case "prim":
        return s.t;
      case "arr": {
        const inner = render(s.of, singular(hint));
        return /[|&]/.test(inner) ? `${o.readonly ? "readonly " : ""}(${inner})[]` : `${o.readonly ? "readonly " : ""}${inner}[]`;
      }
      case "union":
        return s.of.map((x) => render(x, hint)).join(" | ");
      case "obj": {
        const lines = [...s.fields].map(([k, f]) => `  ${ro}${key(k)}${o.optional && f.optional ? "?" : ""}: ${render(f.shape, pascal(k))};`);
        const body = lines.join("\n");
        const existing = bodies.get(body);
        if (existing) return existing;
        const name = unique(pascal(hint));
        bodies.set(body, name);
        decls.push({ name, body });
        return name;
      }
    }
  };
  const rootShape = shapeOf([data]);
  const ex = o.exported ? "export " : "";
  const rootName = pascal(o.root || "Root");
  let rootAlias = "";
  if (rootShape.k === "obj") {
    used.add(rootName);
    // render children first so nested decls come after root
    const lines = [...rootShape.fields].map(([k, f]) => `  ${ro}${key(k)}${o.optional && f.optional ? "?" : ""}: ${render(f.shape, pascal(k))};`);
    decls.unshift({ name: rootName, body: lines.join("\n") });
  } else {
    rootAlias = `${ex}type ${rootName} = ${render(rootShape, rootShape.k === "arr" ? rootName : rootName)};`;
  }
  const out = decls.map((d) => (o.style === "interface" ? `${ex}interface ${d.name} {\n${d.body}\n}` : `${ex}type ${d.name} = {\n${d.body}\n};`));
  if (rootAlias) out.unshift(rootAlias);
  return out.join("\n\n") + "\n";
}

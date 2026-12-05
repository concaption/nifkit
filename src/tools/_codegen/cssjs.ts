// CSS <-> JavaScript style objects (React inline styles, CSS-in-JS objects).
import { parseCss, splitSelectors, type CssDecl, type CssNode } from "./css";
import { isCall, isIdent, isPlainObj, LitParser, type Lit } from "./jslit";
import { cssPropToJs, isUnitless, quoteJs, styleValue } from "./markup";

export type CssToJsOptions = { format: "object" | "json"; pxToNumber: boolean; quote: '"' | "'"; nest: boolean; indent: string };

type Obj = { [k: string]: string | Obj };

const keyText = (k: string, o: CssToJsOptions) => (o.format === "json" || !/^[A-Za-z_$][\w$]*$/.test(k) ? quoteJs(k, o.format === "json" ? '"' : o.quote) : k);

function declsObj(decls: CssDecl[], into: Obj = {}): Obj {
  for (const d of decls) into[cssPropToJs(d.prop)] = d.value.replace(/\s*!important$/i, "");
  return into;
}

function print(obj: Obj, o: CssToJsOptions, depth: number): string {
  const pad = o.indent.repeat(depth + 1);
  const entries = Object.entries(obj);
  if (!entries.length) return "{}";
  const lines = entries.map(([k, v]) => {
    if (typeof v === "object") return `${pad}${keyText(k, o)}: ${print(v, o, depth + 1)}`;
    const val = o.format === "json" ? (/^-?\d+(\.\d+)?$/.test(v) && (isUnitless(k) || v === "0") ? v : o.pxToNumber && /^-?\d+(\.\d+)?px$/.test(v) && !isUnitless(k) ? v.slice(0, -2) : JSON.stringify(v)) : styleValue(k, v, o.pxToNumber, o.quote);
    return `${pad}${keyText(k, o)}: ${val}`;
  });
  return `{\n${lines.join(",\n")}${o.format === "object" ? "," : ""}\n${o.indent.repeat(depth)}}`;
}

export function cssToJs(input: string, o: CssToJsOptions): string {
  const nodes = parseCss(input);
  // Bare declarations: one flat style object.
  if (nodes.length === 1 && nodes[0].kind === "rule" && !nodes[0].selector && !nodes[0].children.length) return print(declsObj(nodes[0].decls), o, 0) + "\n";
  const root: Obj = {};
  const place = (sel: string, decls: CssDecl[], container: Obj) => {
    if (!o.nest) {
      const target = (container[sel] as Obj) ?? {};
      container[sel] = declsObj(decls, target);
      return;
    }
    // Nest ".a:hover" under ".a" as "&:hover".
    const m = /^(.*?[^\s>+~])((?::{1,2}[\w-]+(?:\([^)]*\))?)+)$/.exec(sel);
    if (m && container[m[1]] !== undefined && typeof container[m[1]] === "object") {
      const parent = container[m[1]] as Obj;
      parent["&" + m[2]] = declsObj(decls, (parent["&" + m[2]] as Obj) ?? {});
    } else container[sel] = declsObj(decls, (container[sel] as Obj) ?? {});
  };
  const visit = (n: CssNode, container: Obj) => {
    if (n.kind === "at") {
      const key = `@${n.name} ${n.prelude}`.trim();
      const inner = (container[key] as Obj) ?? {};
      container[key] = inner;
      n.children.forEach((c) => visit(c, inner));
      if (n.decls.length) declsObj(n.decls, inner);
      return;
    }
    for (const sel of splitSelectors(n.selector)) {
      place(sel, n.decls, container);
      n.children.forEach((c) => visit({ ...c, selector: c.kind === "rule" ? (c.selector.includes("&") ? c.selector.replace(/&/g, sel) : `${sel} ${c.selector}`) : "" } as CssNode, container));
    }
  };
  nodes.forEach((n) => visit(n, root));
  return print(root, o, 0) + "\n";
}

// ---- JS object -> CSS ---------------------------------------------------------------------------------
const TAGS = new Set("html body main header footer nav section article aside div span p a h1 h2 h3 h4 h5 h6 ul ol li button input textarea select label form img table thead tbody tr td th pre code blockquote figure hr svg".split(" "));

export type JsToCssOptions = { selector: string; addPx: boolean; indent: string };

const kebab = (k: string) => (k.startsWith("--") ? k : k.replace(/^(Webkit|Moz|O)(?=[A-Z])/, (m) => "-" + m.toLowerCase()).replace(/^ms(?=[A-Z])/, "-ms").replace(/[A-Z]/g, (m) => "-" + m.toLowerCase()));

function litToString(v: Lit): string {
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (isIdent(v)) return v.$ident;
  if (isCall(v)) return `${v.$call}(...)`;
  return "";
}

export function jsToCss(input: string, o: JsToCssOptions): string {
  const src = input.trim().replace(/^(export\s+default|module\.exports\s*=|(?:export\s+)?(?:const|let|var)\s+[\w$]+(?:\s*:\s*[\w$.<>[\]]+)?\s*=)\s*/, "").replace(/(\s+as\s+const)?;?\s*$/, "").replace(/^style=\{\{/, "{").replace(/\}\}$/, "}");
  const p = new LitParser(src);
  const v = p.value();
  if (!isPlainObj(v)) throw new Error("NOT_OBJECT");
  const out: string[] = [];
  const decl = (k: string, val: Lit) => {
    const prop = kebab(k);
    let s = litToString(val);
    if (typeof val === "number" && o.addPx && val !== 0 && !isUnitless(k)) s = `${val}px`;
    return `${prop}: ${s};`;
  };
  const rule = (sel: string, obj: { [k: string]: Lit }, depth: number) => {
    const pad = o.indent.repeat(depth);
    const plain = Object.entries(obj).filter(([, x]) => !isPlainObj(x));
    const nested = Object.entries(obj).filter(([, x]) => isPlainObj(x)) as [string, { [k: string]: Lit }][];
    if (plain.length) out.push(`${pad}${sel} {`, ...plain.map(([k, x]) => `${pad}${o.indent}${decl(k, x)}`), `${pad}}`, "");
    for (const [k, x] of nested) {
      if (k.startsWith("@")) {
        out.push(`${pad}${k} {`);
        rule(sel, x, depth + 1);
        if (out[out.length - 1] === "") out.pop();
        out.push(`${pad}}`, "");
      } else {
        const child = !sel ? k : k.includes("&") ? k.replace(/&/g, sel) : /^[:[]/.test(k) ? sel + k : `${sel} ${k}`;
        rule(child, x, depth);
      }
    }
  };
  const entries = Object.entries(v);
  // A map of selectors ({ ".card": {...} }) or one style object ({ color: "red" }).
  const isSheet = entries.length > 0 && entries.every(([, x]) => isPlainObj(x));
  // Plain keys in a style sheet object ({ container: {...} }) are class names, unless they are HTML tags.
  const asSelector = (k: string) => (/^[A-Za-z_][\w-]*$/.test(k) && !TAGS.has(k.toLowerCase()) ? "." + k : k);
  if (isSheet) for (const [k, x] of entries) k.startsWith("@") ? rule("", { [k]: x }, 0) : rule(asSelector(k), x as { [k: string]: Lit }, 0);
  else rule(o.selector.trim() || ".element", v, 0);
  while (out[out.length - 1] === "") out.pop();
  return out.join("\n") + "\n";
}

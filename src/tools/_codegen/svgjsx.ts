// SVG -> React component (web) and -> react-native-svg component.
import { cleanSvg, collect, parseSvg, toJsx, type MNode } from "./markup";
import { pascal } from "./naming";

export type SvgJsxOptions = {
  name: string;
  ts: boolean;
  spread: boolean;
  em: boolean; // width/height = 1em
  currentColor: boolean;
  clean: boolean;
  exportStyle: "default" | "named";
  memo: boolean;
  indent: string;
};

type El = Extract<MNode, { t: "el" }>;
const isColor = (v: string) => !/^(none|transparent|inherit|currentColor|url\()/i.test(v.trim()) && v.trim() !== "";

/** Thrown when the input has no <svg> element; tools show their own message. */
export class NoSvgError extends Error {}

/** Shared pre-processing: parse, clean, size to 1em, currentColor. */
function prepare(src: string, o: Pick<SvgJsxOptions, "clean" | "em" | "currentColor">): El {
  let nodes = parseSvg(src);
  if (o.clean) nodes = cleanSvg(nodes);
  const svg = nodes.find((n): n is El => n.t === "el" && n.name === "svg");
  if (!svg) throw new NoSvgError();
  if (o.em) {
    const get = (k: string) => svg.attrs.find(([a]) => a === k)?.[1];
    // Keep the drawing's proportions through viewBox; add one from width/height when missing.
    if (!get("viewBox")) {
      const w = parseFloat(get("width") ?? "");
      const h = parseFloat(get("height") ?? "");
      if (w && h) svg.attrs.push(["viewBox", `0 0 ${w} ${h}`]);
    }
    svg.attrs = svg.attrs.filter(([a]) => a !== "width" && a !== "height");
    svg.attrs.push(["width", "1em"], ["height", "1em"]);
  }
  if (o.currentColor) {
    const walk = (ns: MNode[]) => {
      for (const n of ns) {
        if (n.t !== "el") continue;
        n.attrs = n.attrs.map(([k, v]) => ((k === "fill" || k === "stroke") && isColor(v) ? [k, "currentColor"] : [k, v]));
        walk(n.kids);
      }
    };
    walk([svg]);
  }
  // xmlns:xlink is only needed when xlink:* attributes remain.
  if (!JSON.stringify(svg.kids).includes("xlink:")) svg.attrs = svg.attrs.filter(([k]) => k !== "xmlns:xlink");
  return svg;
}

function wrap(name: string, params: string, body: string, o: { memo: boolean; exportStyle: "default" | "named"; indent: string }) {
  const fn = `function ${name}(${params}) {\n${o.indent}return (\n${body}\n${o.indent});\n}`;
  if (o.memo) return [o.exportStyle === "named" ? "export " + fn : fn, "", o.exportStyle === "default" ? `export default memo(${name});` : `export const ${name}Memo = memo(${name});`];
  return [(o.exportStyle === "default" ? "export default " : "export ") + fn];
}

export function svgToJsx(src: string, o: SvgJsxOptions): string {
  const svg = prepare(src, o);
  const name = pascal(o.name) || "Icon";
  const body = toJsx([svg], { indent: o.indent, svg: true, selfCloseEmpty: true, pxToNumber: false, quote: '"', keepComments: false, rootExtra: o.spread ? "{...props}" : undefined }, 2);
  const lines: string[] = [];
  if (o.ts && o.spread) lines.push(`import type { SVGProps } from "react";`);
  if (o.memo) lines.push(`import { memo } from "react";`);
  if (lines.length) lines.push("");
  lines.push(...wrap(name, o.spread ? (o.ts ? "props: SVGProps<SVGSVGElement>" : "props") : "", body, o));
  return lines.join("\n") + "\n";
}

const RN_TAGS: Record<string, string> = {
  svg: "Svg",
  path: "Path",
  g: "G",
  circle: "Circle",
  ellipse: "Ellipse",
  rect: "Rect",
  line: "Line",
  polyline: "Polyline",
  polygon: "Polygon",
  text: "Text",
  tspan: "TSpan",
  textPath: "TextPath",
  defs: "Defs",
  linearGradient: "LinearGradient",
  radialGradient: "RadialGradient",
  stop: "Stop",
  clipPath: "ClipPath",
  mask: "Mask",
  pattern: "Pattern",
  use: "Use",
  symbol: "Symbol",
  image: "Image",
  marker: "Marker",
  foreignObject: "ForeignObject",
  filter: "Filter",
  feGaussianBlur: "FeGaussianBlur",
  feOffset: "FeOffset",
  feColorMatrix: "FeColorMatrix",
  feBlend: "FeBlend",
  feFlood: "FeFlood",
  feComposite: "FeComposite",
  feMerge: "FeMerge",
  feMergeNode: "FeMergeNode",
  feDropShadow: "FeDropShadow",
};

/** Returns the code and what had to be dropped (react-native-svg has no CSS, <style>, <title>, ...). */
export function svgToReactNative(src: string, o: SvgJsxOptions): { code: string; dropped: string[]; droppedAttrs: string[] } {
  const svg = prepare(src, o);
  const used = new Set<string>();
  const dropped = new Set(collect([svg], (n) => !RN_TAGS[n.name]));
  const droppedAttrs = new Set<string>();
  const body = toJsx(
    [svg],
    {
      indent: o.indent,
      svg: true,
      selfCloseEmpty: true,
      pxToNumber: false,
      quote: '"',
      keepComments: false,
      rootExtra: o.spread ? "{...props}" : undefined,
      tag: (n) => {
        const t = RN_TAGS[n];
        if (!t) return null;
        used.add(t);
        return t;
      },
      attr: (_el, name, value) => {
        if (name === "className") return droppedAttrs.add("class"), null;
        if (name === "xmlns" || name === "xmlnsXlink" || name === "version" || name === "xmlSpace") return null;
        if (name === "xlinkHref") return ["href", value];
        return [name, value];
      },
    },
    2,
  );
  // style={{ fill: "red", strokeWidth: 2 }} becomes separate props: react-native-svg has no CSS.
  const withStyles = body.replace(/ style=\{\{ ([^}]*) \}\}/g, (_, inner: string) =>
    inner
      .split(/,\s(?=["\w$-]+:)/)
      .map((kv) => {
        const i = kv.indexOf(":");
        const k = kv.slice(0, i).trim();
        const v = kv.slice(i + 1).trim();
        return ` ${k}=${/^".*"$/.test(v) ? v : `{${v}}`}`;
      })
      .join(""),
  );
  const name = pascal(o.name) || "Icon";
  const extras = [...[...used].filter((u) => u !== "Svg").sort(), ...(o.ts && o.spread ? ["type SvgProps"] : [])];
  const lines = [`import Svg${extras.length ? `, { ${extras.join(", ")} }` : ""} from "react-native-svg";`];
  if (o.memo) lines.push(`import { memo } from "react";`);
  lines.push("", ...wrap(name, o.spread ? (o.ts ? "props: SvgProps" : "props") : "", withStyles, o));
  return { code: lines.join("\n") + "\n", dropped: [...dropped], droppedAttrs: [...droppedAttrs] };
}

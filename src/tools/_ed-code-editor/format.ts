// "Format document": JSON with the built-in parser, everything else with Prettier's standalone build,
// loaded only when the user formats (one plugin set per language).
import type { Formatter } from "./langs";

export async function formatCode(kind: Formatter, text: string, o: { tabWidth: number; useTabs: boolean }): Promise<string> {
  if (kind === "json") {
    try {
      return JSON.stringify(JSON.parse(text), null, o.useTabs ? "\t" : o.tabWidth) + "\n";
    } catch {
      // JSON with comments or trailing commas: let Prettier's json5-tolerant parser try.
    }
  }
  const prettier = await import("prettier/standalone");
  const babel = () => import("prettier/plugins/babel");
  const estree = () => import("prettier/plugins/estree");
  const postcss = () => import("prettier/plugins/postcss");
  const loaders: Record<Formatter, { parser: string; plugins: (() => Promise<unknown>)[] }> = {
    json: { parser: "json", plugins: [babel, estree] },
    babel: { parser: "babel", plugins: [babel, estree] },
    typescript: { parser: "typescript", plugins: [() => import("prettier/plugins/typescript"), estree] },
    css: { parser: "css", plugins: [postcss] },
    scss: { parser: "scss", plugins: [postcss] },
    less: { parser: "less", plugins: [postcss] },
    html: { parser: "html", plugins: [() => import("prettier/plugins/html"), babel, estree, postcss] },
    vue: { parser: "vue", plugins: [() => import("prettier/plugins/html"), babel, estree, postcss] },
    markdown: { parser: "markdown", plugins: [() => import("prettier/plugins/markdown")] },
    yaml: { parser: "yaml", plugins: [() => import("prettier/plugins/yaml")] },
  };
  const l = loaders[kind];
  const plugins = (await Promise.all(l.plugins.map((p) => p()))) as never[];
  return prettier.format(text, { parser: l.parser, plugins, tabWidth: o.tabWidth, useTabs: o.useTabs });
}

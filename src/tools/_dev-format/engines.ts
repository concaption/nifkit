// Lazy loaders for every formatting engine the dev-format pack uses. Nothing here is imported at page load:
// each loader runs the first time a tool formats, and the module (and WebAssembly binary) is cached after that.

export type PrettierPlugin = "babel" | "estree" | "typescript" | "postcss" | "graphql" | "java" | "php";

const pluginLoaders: Record<PrettierPlugin, () => Promise<unknown>> = {
  babel: () => import("prettier/plugins/babel"),
  estree: () => import("prettier/plugins/estree"),
  typescript: () => import("prettier/plugins/typescript"),
  postcss: () => import("prettier/plugins/postcss"),
  graphql: () => import("prettier/plugins/graphql"),
  java: () => import("prettier-plugin-java").then((m) => (m as { default?: unknown }).default ?? m),
  php: () => import("@prettier/plugin-php/standalone").then((m) => (m as { default?: unknown }).default ?? m),
};
const pluginCache = new Map<PrettierPlugin, Promise<unknown>>();

/** Format with Prettier's standalone build and the named plugins. */
export async function prettierFormat(src: string, parser: string, plugins: PrettierPlugin[], options: Record<string, unknown> = {}) {
  const prettier = await import("prettier/standalone");
  const loaded = await Promise.all(
    plugins.map((p) => {
      if (!pluginCache.has(p)) pluginCache.set(p, pluginLoaders[p]());
      return pluginCache.get(p)!;
    }),
  );
  return prettier.format(src, { parser, plugins: loaded as never[], ...options });
}

/** Options shared by the Prettier-based tools. */
export type PrettierBase = { printWidth: number; tabWidth: number; useTabs: boolean };

// ---- WebAssembly formatters (@wasm-fmt/*). The "web" entry fetches its .wasm next to the chunk. ------------

let go: Promise<typeof import("@wasm-fmt/gofmt/web")> | null = null;
export async function gofmt(src: string) {
  go ??= import("@wasm-fmt/gofmt/web").then(async (m) => (await m.default(), m));
  return (await go).format(src);
}

let ruff: Promise<typeof import("@wasm-fmt/ruff_fmt/web")> | null = null;
export type RuffConfig = NonNullable<Parameters<typeof import("@wasm-fmt/ruff_fmt/web").format>[2]>;
export async function ruffFormat(src: string, config: RuffConfig, pyi = false) {
  ruff ??= import("@wasm-fmt/ruff_fmt/web").then(async (m) => (await m.default(), m));
  return (await ruff).format(src, pyi ? "main.pyi" : "main.py", config);
}

let sh: Promise<typeof import("@wasm-fmt/shfmt/web")> | null = null;
export type ShfmtOptions = NonNullable<Parameters<typeof import("@wasm-fmt/shfmt/web").format>[2]>;
export async function shfmt(src: string, path: string, options: ShfmtOptions) {
  sh ??= import("@wasm-fmt/shfmt/web").then(async (m) => (await m.default(), m));
  return (await sh).format(src, path, options);
}

let taplo: Promise<typeof import("@wasm-fmt/taplo_fmt/web")> | null = null;
export type TaploOptions = NonNullable<Parameters<typeof import("@wasm-fmt/taplo_fmt/web").format>[1]>;
export async function taploFormat(src: string, options: TaploOptions) {
  taplo ??= import("@wasm-fmt/taplo_fmt/web").then(async (m) => (await m.default(), m));
  return (await taplo).format(src, options);
}

let clang: Promise<typeof import("@wasm-fmt/clang-format/web")> | null = null;
export async function clangFormat(src: string, filename: string, style: string) {
  clang ??= import("@wasm-fmt/clang-format/web").then(async (m) => (await m.default(), m));
  return (await clang).format(src, filename, style);
}

/** Make a formatter error from a WebAssembly engine readable (they often throw plain strings). */
export function engineError(e: unknown) {
  return e instanceof Error ? e : new Error(String(e));
}

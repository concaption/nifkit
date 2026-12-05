// Languages the code editor knows: which extensions map to them, how to load their CodeMirror support
// (on demand), and which formatter can tidy them.
import type { Extension } from "@codemirror/state";

export type Formatter = "json" | "babel" | "typescript" | "css" | "scss" | "less" | "html" | "vue" | "markdown" | "yaml";
export type Lang = { id: string; label: string; exts: string[]; names?: string[]; load?: () => Promise<Extension>; format?: Formatter; preview?: "markdown" | "html" };

export const LANGS: Lang[] = [
  { id: "plain", label: "Plain text", exts: ["txt", "text", "log", "csv", "tsv", "env", "ini", "cfg", "conf", "properties", "gitignore", "dockerignore", "editorconfig", "sh", "bash", "zsh", "bat", "ps1"], names: ["Dockerfile", "Makefile", "LICENSE", "Procfile"] },
  { id: "javascript", label: "JavaScript", exts: ["js", "mjs", "cjs"], load: async () => (await import("@codemirror/lang-javascript")).javascript(), format: "babel" },
  { id: "jsx", label: "JavaScript JSX", exts: ["jsx"], load: async () => (await import("@codemirror/lang-javascript")).javascript({ jsx: true }), format: "babel" },
  { id: "typescript", label: "TypeScript", exts: ["ts", "mts", "cts"], load: async () => (await import("@codemirror/lang-javascript")).javascript({ typescript: true }), format: "typescript" },
  { id: "tsx", label: "TypeScript JSX", exts: ["tsx"], load: async () => (await import("@codemirror/lang-javascript")).javascript({ typescript: true, jsx: true }), format: "typescript" },
  { id: "json", label: "JSON", exts: ["json", "jsonc", "json5", "webmanifest", "geojson", "map", "har"], load: async () => (await import("@codemirror/lang-json")).json(), format: "json" },
  { id: "html", label: "HTML", exts: ["html", "htm", "xht"], load: async () => (await import("@codemirror/lang-html")).html(), format: "html", preview: "html" },
  { id: "vue", label: "Vue / Svelte", exts: ["vue", "svelte"], load: async () => (await import("@codemirror/lang-html")).html(), format: "vue" },
  { id: "css", label: "CSS", exts: ["css"], load: async () => (await import("@codemirror/lang-css")).css(), format: "css" },
  { id: "scss", label: "SCSS / Less", exts: ["scss", "sass", "less"], load: async () => (await import("@codemirror/lang-css")).css(), format: "scss" },
  { id: "markdown", label: "Markdown", exts: ["md", "markdown", "mdx", "mkd"], names: ["README"], load: async () => (await import("@codemirror/lang-markdown")).markdown(), format: "markdown", preview: "markdown" },
  { id: "python", label: "Python", exts: ["py", "pyw", "pyi"], load: async () => (await import("@codemirror/lang-python")).python() },
  { id: "xml", label: "XML / SVG", exts: ["xml", "svg", "xsd", "xsl", "xslt", "rss", "atom", "plist", "csproj", "xhtml", "kml", "gpx"], load: async () => (await import("@codemirror/lang-xml")).xml() },
  { id: "sql", label: "SQL", exts: ["sql"], load: async () => (await import("@codemirror/lang-sql")).sql() },
  { id: "yaml", label: "YAML", exts: ["yml", "yaml"], load: async () => (await import("@codemirror/lang-yaml")).yaml(), format: "yaml" },
  { id: "php", label: "PHP", exts: ["php", "phtml"], load: async () => (await import("@codemirror/lang-php")).php() },
  { id: "java", label: "Java", exts: ["java", "kt", "kts"], load: async () => (await import("@codemirror/lang-java")).java() },
  { id: "cpp", label: "C / C++", exts: ["c", "h", "cpp", "cc", "cxx", "hpp", "hh", "hxx", "ino", "cs", "m"], load: async () => (await import("@codemirror/lang-cpp")).cpp() },
  { id: "rust", label: "Rust", exts: ["rs"], load: async () => (await import("@codemirror/lang-rust")).rust() },
  { id: "go", label: "Go", exts: ["go"], load: async () => (await import("@codemirror/lang-go")).go() },
];

export const langById = (id: string) => LANGS.find((l) => l.id === id) ?? LANGS[0];

export function extOf(name: string) {
  const i = name.lastIndexOf(".");
  return i > 0 ? name.slice(i + 1).toLowerCase() : i === 0 ? name.slice(1).toLowerCase() : "";
}

/** Language id for a file name (falls back to plain text). */
export function detectLang(name: string): string {
  const base = name.replace(/\.[^.]+$/, "");
  const ext = extOf(name);
  for (const l of LANGS) if (l.names?.includes(name) || (!ext && l.names?.includes(base))) return l.id;
  for (const l of LANGS) if (ext && l.exts.includes(ext)) return l.id;
  return "plain";
}

/** Extension to give a new file of this language. */
export const defaultExt = (id: string) => (id === "plain" ? "txt" : langById(id).exts[0]);

// Read-only syntax highlighting for snippets: Lezer parsers from the CodeMirror language packages (already
// dependencies, loaded per language on demand) and a tag highlighter that maps to theme tokens.
import { highlightCode, tagHighlighter, tags as t } from "@lezer/highlight";
import type { Language } from "@codemirror/language";
type Parser = Language["parser"];

export type SnipLang = { id: string; label: string; load?: () => Promise<Parser> };
export const SNIP_LANGS: SnipLang[] = [
  { id: "plain", label: "Plain text" },
  { id: "shell", label: "Shell" },
  { id: "javascript", label: "JavaScript", load: async () => (await import("@codemirror/lang-javascript")).javascript({ jsx: true }).language.parser },
  { id: "typescript", label: "TypeScript", load: async () => (await import("@codemirror/lang-javascript")).javascript({ typescript: true, jsx: true }).language.parser },
  { id: "python", label: "Python", load: async () => (await import("@codemirror/lang-python")).python().language.parser },
  { id: "json", label: "JSON", load: async () => (await import("@codemirror/lang-json")).json().language.parser },
  { id: "html", label: "HTML", load: async () => (await import("@codemirror/lang-html")).html().language.parser },
  { id: "css", label: "CSS", load: async () => (await import("@codemirror/lang-css")).css().language.parser },
  { id: "sql", label: "SQL", load: async () => (await import("@codemirror/lang-sql")).sql().language.parser },
  { id: "yaml", label: "YAML", load: async () => (await import("@codemirror/lang-yaml")).yaml().language.parser },
  { id: "markdown", label: "Markdown", load: async () => (await import("@codemirror/lang-markdown")).markdown().language.parser },
  { id: "go", label: "Go", load: async () => (await import("@codemirror/lang-go")).go().language.parser },
  { id: "rust", label: "Rust", load: async () => (await import("@codemirror/lang-rust")).rust().language.parser },
  { id: "java", label: "Java / Kotlin", load: async () => (await import("@codemirror/lang-java")).java().language.parser },
  { id: "cpp", label: "C / C++ / C#", load: async () => (await import("@codemirror/lang-cpp")).cpp().language.parser },
  { id: "php", label: "PHP", load: async () => (await import("@codemirror/lang-php")).php().language.parser },
  { id: "xml", label: "XML / SVG", load: async () => (await import("@codemirror/lang-xml")).xml().language.parser },
];
export const langLabel = (id: string) => SNIP_LANGS.find((l) => l.id === id)?.label ?? id;

const parsers = new Map<string, Promise<Parser | null>>();
export function parserFor(id: string): Promise<Parser | null> {
  let p = parsers.get(id);
  if (!p) {
    const l = SNIP_LANGS.find((x) => x.id === id);
    p = l?.load ? l.load().catch(() => null) : Promise.resolve(null);
    parsers.set(id, p);
  }
  return p;
}

export const HL = tagHighlighter([
  { tag: [t.keyword, t.operatorKeyword, t.modifier, t.controlKeyword, t.definitionKeyword, t.moduleKeyword], class: "text-brand-primary font-medium" },
  { tag: [t.string, t.special(t.string), t.regexp, t.attributeValue], class: "text-semantic-success" },
  { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], class: "text-text-tertiary italic" },
  { tag: [t.number, t.bool, t.null, t.atom, t.unit], class: "text-semantic-warning" },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.macroName], class: "text-semantic-info" },
  { tag: [t.typeName, t.className, t.namespace, t.tagName, t.heading], class: "text-semantic-error" },
  { tag: [t.propertyName, t.attributeName, t.labelName], class: "text-semantic-info" },
  { tag: [t.meta, t.processingInstruction, t.punctuation], class: "text-text-secondary" },
  { tag: [t.emphasis], class: "italic" },
  { tag: [t.strong], class: "font-semibold" },
  { tag: [t.link, t.url], class: "underline" },
]);

const SHELL_RE = /(#.*$)|("(?:[^"\\]|\\.)*"|'[^']*')|(\$\{?\w+\}?)|(^\s*[\w./-]+|\|\s*[\w./-]+|&&\s*[\w./-]+)|(\s--?[\w-]+)/gm;
const SHELL_CLS = ["text-text-tertiary italic", "text-semantic-success", "text-semantic-warning", "text-brand-primary font-medium", "text-semantic-info"];

/** Highlighted runs: [text, className]. Without a parser (plain, or still loading) the code comes back as one run. */
export function highlight(code: string, langId: string, parser: Parser | null): [string, string][] {
  const out: [string, string][] = [];
  if (langId === "shell") {
    let last = 0;
    for (const m of code.matchAll(SHELL_RE)) {
      const idx = m.index ?? 0;
      if (idx > last) out.push([code.slice(last, idx), ""]);
      const g = [1, 2, 3, 4, 5].find((k) => m[k] !== undefined)!;
      out.push([m[0], SHELL_CLS[g - 1]]);
      last = idx + m[0].length;
    }
    if (last < code.length) out.push([code.slice(last), ""]);
    return out;
  }
  if (!parser || code.length > 200_000) return [[code, ""]];
  highlightCode(
    code,
    parser.parse(code),
    HL,
    (text, cls) => out.push([text, cls]),
    () => out.push(["\n", ""]),
  );
  return out;
}

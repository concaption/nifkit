// CodeMirror pieces for the API client, loaded on demand. Builds on the code editor's engine (same pack) and adds
// {{variable}} highlighting with a hover, read-only mode and a programmatic search.
import { SearchCursor, SearchQuery, findNext, findPrevious, setSearchQuery } from "@codemirror/search";
import { EditorState, StateEffect, type Extension } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, hoverTooltip, keymap, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import { createState, loadLang, settingsEffects, replaceDoc } from "../_ed-code-editor/cm";

export { EditorView, EditorState, loadLang, settingsEffects, replaceDoc, SearchQuery, setSearchQuery, findNext, findPrevious, SearchCursor };
export type { ViewUpdate };

export type VarLookup = (name: string) => { value: string; secret: boolean; source: string } | null;

export const refreshVars = StateEffect.define<null>();
const VAR = /\{\{\s*([^{}]+?)\s*\}\}/g;

function varPlugin(get: () => VarLookup | null) {
  const known = Decoration.mark({ class: "ac-var ac-var-ok" });
  const unknown = Decoration.mark({ class: "ac-var ac-var-bad" });
  const build = (view: EditorView): DecorationSet => {
    const look = get();
    if (!look) return Decoration.none;
    const ranges = [];
    for (const { from, to } of view.visibleRanges) {
      const text = view.state.sliceDoc(from, to);
      for (const m of text.matchAll(VAR)) {
        const s = from + (m.index ?? 0);
        ranges.push((look(m[1]) ? known : unknown).range(s, s + m[0].length));
      }
    }
    return Decoration.set(ranges, true);
  };
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = build(view);
      }
      update(u: ViewUpdate) {
        if (u.docChanged || u.viewportChanged || u.transactions.some((t) => t.effects.some((e) => e.is(refreshVars)))) this.decorations = build(u.view);
      }
    },
    { decorations: (v) => v.decorations },
  );
}

function varHover(get: () => VarLookup | null, labels: { unresolved: string; secret: string }) {
  return hoverTooltip((view, pos) => {
    const look = get();
    if (!look) return null;
    const line = view.state.doc.lineAt(pos);
    for (const m of line.text.matchAll(VAR)) {
      const from = line.from + (m.index ?? 0);
      const to = from + m[0].length;
      if (pos < from || pos > to) continue;
      const v = look(m[1]);
      return {
        pos: from,
        end: to,
        above: true,
        create: () => {
          const dom = document.createElement("div");
          dom.className = "ac-var-tip";
          dom.textContent = v ? `${m[1]} = ${v.secret ? labels.secret : v.value} (${v.source})` : `${m[1]}: ${labels.unresolved}`;
          return { dom };
        },
      };
    }
    return null;
  });
}

const varTheme = EditorView.baseTheme({
  ".ac-var": { borderRadius: "3px", padding: "0 1px" },
  ".ac-var-ok": { color: "rgb(var(--fx-brand-primary))", backgroundColor: "rgb(var(--fx-brand-primary) / 0.10)" },
  ".ac-var-bad": { color: "rgb(var(--fx-error))", backgroundColor: "rgb(var(--fx-error) / 0.10)", textDecoration: "underline wavy rgb(var(--fx-error) / 0.6)" },
  ".ac-var-tip": { padding: "4px 8px", fontSize: "12px", fontFamily: "ui-monospace, monospace" },
});

export function makeState(opts: {
  doc: string;
  lang: Extension;
  dark: boolean;
  readOnly: boolean;
  wrap: boolean;
  onChange: (u: ViewUpdate) => void;
  vars: () => VarLookup | null;
  labels: { unresolved: string; secret: string };
  keys: { key: string; run: () => boolean }[];
}) {
  const extra: Extension[] = [keymap.of(opts.keys.map((k) => ({ key: k.key, run: () => k.run(), preventDefault: true })))];
  if (opts.readOnly) extra.push(EditorState.readOnly.of(true), EditorView.editable.of(true));
  extra.push(varPlugin(opts.vars), varHover(opts.vars, opts.labels), varTheme);
  return createState(opts.doc, opts.lang, { dark: opts.dark, wrap: opts.wrap, tabSize: 2, useTabs: false }, {}, opts.onChange, extra);
}

/** Count matches of a plain, case-insensitive query. */
export function countMatches(view: EditorView, q: string) {
  if (!q) return 0;
  let n = 0;
  const c = new SearchCursor(view.state.doc, q, 0, view.state.doc.length, (s) => s.toLowerCase());
  while (!c.next().done && n < 100000) n++;
  return n;
}

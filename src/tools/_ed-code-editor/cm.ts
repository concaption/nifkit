// Everything that touches CodeMirror lives here, so the whole editor engine is one lazily loaded chunk.
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from "@codemirror/autocomplete";
import {
  addCursorAbove,
  addCursorBelow,
  copyLineDown,
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
  redo,
  selectAll,
  toggleComment,
  undo,
} from "@codemirror/commands";
import {
  bracketMatching,
  defaultHighlightStyle,
  foldAll,
  foldGutter,
  foldKeymap,
  indentOnInput,
  indentUnit,
  syntaxHighlighting,
  unfoldAll,
} from "@codemirror/language";
import { gotoLine, highlightSelectionMatches, openSearchPanel, search, searchKeymap, selectNextOccurrence } from "@codemirror/search";
import { Compartment, EditorSelection, EditorState, Prec, type Extension } from "@codemirror/state";
import { oneDarkHighlightStyle } from "@codemirror/theme-one-dark";
import {
  crosshairCursor,
  drawSelection,
  dropCursor,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  rectangularSelection,
  type ViewUpdate,
} from "@codemirror/view";
import { langById } from "./langs";

export { EditorState, EditorView, EditorSelection, undo, redo, selectAll, toggleComment, foldAll, unfoldAll, gotoLine, openSearchPanel, addCursorAbove, addCursorBelow, selectNextOccurrence };
export type { ViewUpdate };

export type Settings = { dark: boolean; wrap: boolean; tabSize: number; useTabs: boolean };

const comp = { lang: new Compartment(), theme: new Compartment(), wrap: new Compartment(), indent: new Compartment(), phrases: new Compartment() };

/** Editor chrome drawn from the site's theme variables, so it follows every theme and dark mode. */
function chrome(dark: boolean) {
  return EditorView.theme(
    {
      "&": { height: "100%", fontSize: "var(--ced-font, 14px)", color: "rgb(var(--fx-text-primary))", backgroundColor: "rgb(var(--fx-surface-card))" },
      ".cm-scroller": { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace', lineHeight: "1.6" },
      ".cm-content": { caretColor: "rgb(var(--fx-text-primary))" },
      ".cm-cursor, .cm-dropCursor": { borderLeftColor: "rgb(var(--fx-text-primary))" },
      ".cm-gutters": { backgroundColor: "rgb(var(--fx-surface-section))", color: "rgb(var(--fx-text-muted))", border: "none", borderInlineEnd: "1px solid rgb(var(--fx-text-primary) / 0.08)" },
      ".cm-activeLine": { backgroundColor: "rgb(var(--fx-brand-primary) / 0.06)" },
      ".cm-activeLineGutter": { backgroundColor: "rgb(var(--fx-brand-primary) / 0.10)", color: "rgb(var(--fx-text-primary))" },
      "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection": { backgroundColor: "rgb(var(--fx-brand-primary) / 0.24) !important" },
      ".cm-selectionMatch": { backgroundColor: "rgb(var(--fx-brand-primary) / 0.12)" },
      ".cm-searchMatch": { backgroundColor: "rgb(250 204 21 / 0.35)", outline: "1px solid rgb(250 204 21 / 0.7)" },
      ".cm-searchMatch.cm-searchMatch-selected": { backgroundColor: "rgb(var(--fx-brand-primary) / 0.35)" },
      "&.cm-focused .cm-matchingBracket": { backgroundColor: "rgb(var(--fx-brand-primary) / 0.18)", outline: "1px solid rgb(var(--fx-brand-primary) / 0.5)" },
      ".cm-foldPlaceholder": { backgroundColor: "rgb(var(--fx-surface-elevated))", border: "none", color: "rgb(var(--fx-text-secondary))", padding: "0 6px" },
      ".cm-panels": { backgroundColor: "rgb(var(--fx-surface-section))", color: "rgb(var(--fx-text-primary))" },
      ".cm-panels.cm-panels-top": { borderBottom: "1px solid rgb(var(--fx-text-primary) / 0.1)" },
      ".cm-panel.cm-search, .cm-panel.cm-gotoLine": { padding: "6px 8px", fontFamily: "inherit", fontSize: "13px" },
      ".cm-panel input[type=text], .cm-textfield": {
        backgroundColor: "rgb(var(--fx-surface-card))",
        color: "rgb(var(--fx-text-primary))",
        border: "1px solid rgb(var(--fx-text-primary) / 0.15)",
        borderRadius: "6px",
        padding: "3px 6px",
        fontSize: "13px",
      },
      ".cm-button": {
        backgroundImage: "none",
        backgroundColor: "rgb(var(--fx-surface-card))",
        color: "rgb(var(--fx-text-primary))",
        border: "1px solid rgb(var(--fx-text-primary) / 0.15)",
        borderRadius: "6px",
        padding: "2px 8px",
        fontSize: "12px",
      },
      ".cm-panel label": { fontSize: "12px", color: "rgb(var(--fx-text-secondary))" },
      ".cm-panel button[name=close]": { color: "rgb(var(--fx-text-secondary))", fontSize: "16px" },
      ".cm-tooltip": { backgroundColor: "rgb(var(--fx-surface-card))", border: "1px solid rgb(var(--fx-text-primary) / 0.12)", borderRadius: "8px" },
      ".cm-tooltip-autocomplete ul li[aria-selected]": { backgroundColor: "rgb(var(--fx-brand-primary))", color: "white" },
    },
    { dark },
  );
}

const themeExt = (dark: boolean) => [chrome(dark), syntaxHighlighting(dark ? oneDarkHighlightStyle : defaultHighlightStyle, { fallback: true })];
const indentExt = (s: Settings) => [EditorState.tabSize.of(s.tabSize), indentUnit.of(s.useTabs ? "\t" : " ".repeat(s.tabSize))];
const wrapExt = (on: boolean) => (on ? EditorView.lineWrapping : []);

const langCache = new Map<string, Extension>();
export async function loadLang(id: string): Promise<Extension> {
  if (langCache.has(id)) return langCache.get(id)!;
  const l = langById(id);
  const ext = l.load ? await l.load() : [];
  langCache.set(id, ext);
  return ext;
}

/** Build a fresh editor state for one file. `listener` receives every view update. */
export function createState(doc: string, lang: Extension, s: Settings, phrases: Record<string, string>, listener: (u: ViewUpdate) => void, extraKeys: Extension) {
  return EditorState.create({
    doc,
    extensions: [
      Prec.highest(extraKeys),
      lineNumbers(),
      highlightActiveLineGutter(),
      highlightSpecialChars(),
      history(),
      foldGutter(),
      drawSelection(),
      dropCursor(),
      EditorState.allowMultipleSelections.of(true),
      indentOnInput(),
      bracketMatching(),
      closeBrackets(),
      autocompletion({ activateOnTyping: true }),
      rectangularSelection(),
      crosshairCursor(),
      highlightActiveLine(),
      highlightSelectionMatches(),
      search({ top: true }),
      keymap.of([
        { key: "Mod-Alt-ArrowUp", run: addCursorAbove },
        { key: "Mod-Alt-ArrowDown", run: addCursorBelow },
        { key: "Shift-Alt-ArrowDown", run: copyLineDown },
        ...closeBracketsKeymap,
        ...defaultKeymap,
        ...searchKeymap,
        ...historyKeymap,
        ...foldKeymap,
        ...completionKeymap,
        indentWithTab,
      ]),
      comp.lang.of(lang),
      comp.theme.of(themeExt(s.dark)),
      comp.wrap.of(wrapExt(s.wrap)),
      comp.indent.of(indentExt(s)),
      comp.phrases.of(EditorState.phrases.of(phrases)),
      EditorView.updateListener.of(listener),
      EditorView.contentAttributes.of({ spellcheck: "false", autocorrect: "off", autocapitalize: "off" }),
    ],
  });
}

/** Effects that bring a state up to the current settings. */
export function settingsEffects(s: Settings) {
  return [comp.theme.reconfigure(themeExt(s.dark)), comp.wrap.reconfigure(wrapExt(s.wrap)), comp.indent.reconfigure(indentExt(s))];
}
export const langEffect = (ext: Extension) => comp.lang.reconfigure(ext);

/** Replace the whole document as one undoable step, keeping the cursor near where it was. */
export function replaceDoc(view: EditorView, text: string) {
  const head = Math.min(view.state.selection.main.head, text.length);
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text }, selection: EditorSelection.cursor(head), scrollIntoView: true, userEvent: "input.format" });
}

/** Replace each selection (or the whole document when nothing is selected) through `fn`. */
export function transformSelections(view: EditorView, fn: (s: string) => string) {
  const st = view.state;
  if (st.selection.ranges.every((r) => r.empty)) return replaceDoc(view, fn(st.doc.toString()));
  view.dispatch(
    st.changeByRange((r) => {
      const out = fn(st.sliceDoc(r.from, r.to));
      return { changes: { from: r.from, to: r.to, insert: out }, range: EditorSelection.range(r.from, r.from + out.length) };
    }),
  );
}

export { keymap };

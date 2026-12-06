// CodeMirror pieces for the LaTeX workspace: compile diagnostics as gutter markers + line highlights, and closing an
// environment when "}" is typed after \begin{name}. Uses only @codemirror/state and /view (already in the editor chunk).
import { RangeSet, StateEffect, StateField, type Extension, type Range } from "@codemirror/state";
import { Decoration, EditorView, GutterMarker, gutter, hoverTooltip, type DecorationSet } from "@codemirror/view";

export type Diag = { line: number; severity: "error" | "warning"; message: string };

const setDiags = StateEffect.define<Diag[]>();

class Marker extends GutterMarker {
  constructor(
    readonly sev: "error" | "warning",
    readonly msg: string,
  ) {
    super();
  }
  eq(o: Marker) {
    return o.sev === this.sev && o.msg === this.msg;
  }
  toDOM() {
    const el = document.createElement("span");
    el.className = "cm-tex-marker cm-tex-" + this.sev;
    el.textContent = this.sev === "error" ? "●" : "▲";
    el.title = this.msg;
    el.setAttribute("aria-label", this.msg);
    return el;
  }
}

type DiagState = { diags: Diag[]; deco: DecorationSet; markers: RangeSet<GutterMarker> };

function build(doc: EditorView["state"]["doc"], diags: Diag[]): DiagState {
  const byLine = new Map<number, Diag>();
  for (const d of diags) {
    const n = Math.max(1, Math.min(doc.lines, d.line));
    const cur = byLine.get(n);
    byLine.set(n, cur ? { line: n, severity: cur.severity === "error" || d.severity === "error" ? "error" : "warning", message: cur.message + "\n" + d.message } : d);
  }
  const decos: Range<Decoration>[] = [];
  const marks: Range<GutterMarker>[] = [];
  for (const n of [...byLine.keys()].sort((a, b) => a - b)) {
    const d = byLine.get(n)!;
    const from = doc.line(n).from;
    decos.push(Decoration.line({ class: "cm-tex-line-" + d.severity }).range(from));
    marks.push(new Marker(d.severity, d.message).range(from));
  }
  return { diags, deco: Decoration.set(decos), markers: RangeSet.of(marks) };
}

const field = StateField.define<DiagState>({
  create: () => ({ diags: [], deco: Decoration.none, markers: RangeSet.empty }),
  update(v, tr) {
    for (const e of tr.effects) if (e.is(setDiags)) return build(tr.state.doc, e.value);
    if (tr.docChanged) return { diags: v.diags, deco: v.deco.map(tr.changes), markers: v.markers.map(tr.changes) };
    return v;
  },
  provide: (f) => EditorView.decorations.from(f, (v) => v.deco),
});

const theme = EditorView.baseTheme({
  ".cm-tex-gutter": { width: "14px" },
  ".cm-tex-marker": { display: "inline-block", width: "12px", textAlign: "center", fontSize: "10px", cursor: "default" },
  ".cm-tex-error": { color: "rgb(220 38 38)" },
  ".cm-tex-warning": { color: "rgb(217 119 6)" },
  ".cm-tex-line-error": { backgroundColor: "rgb(220 38 38 / 0.10)" },
  ".cm-tex-line-warning": { backgroundColor: "rgb(217 119 6 / 0.08)" },
  ".cm-tex-tip": { padding: "4px 8px", maxWidth: "420px", whiteSpace: "pre-wrap", fontSize: "12px" },
});

const tips = hoverTooltip((view, pos) => {
  const st = view.state.field(field, false);
  if (!st?.diags.length) return null;
  const n = view.state.doc.lineAt(pos).number;
  const here = st.diags.filter((d) => Math.max(1, Math.min(view.state.doc.lines, d.line)) === n);
  if (!here.length) return null;
  return {
    pos: view.state.doc.line(n).from,
    create: () => {
      const dom = document.createElement("div");
      dom.className = "cm-tex-tip";
      dom.dir = "ltr";
      dom.textContent = here.map((d) => d.message).join("\n");
      return { dom };
    },
  };
});

export function diagnostics(): Extension {
  return [field, gutter({ class: "cm-tex-gutter", markers: (v) => v.state.field(field).markers }), tips, theme];
}

export function setDiagnostics(view: EditorView, diags: Diag[]) {
  view.dispatch({ effects: setDiags.of(diags) });
}

/** Typing "}" right after \begin{name} closes the environment: \begin{name}, an indented empty line, \end{name}. */
export function autoCloseEnv(): Extension {
  return EditorView.inputHandler.of((view, from, to, text) => {
    if (text !== "}" || from !== to) return false;
    const st = view.state;
    const line = st.doc.lineAt(from);
    const before = line.text.slice(0, from - line.from);
    const m = before.match(/\\begin\{([A-Za-z@]+\*?)$/);
    if (!m) return false;
    const name = m[1];
    const rest = line.text.slice(from - line.from);
    // Only when the rest of the line is empty or the auto-inserted "}".
    if (!/^\}?\s*$/.test(rest)) return false;
    // Already closed? Look at the next non-blank line.
    for (let n = line.number + 1; n <= Math.min(st.doc.lines, line.number + 3); n++) {
      const t = st.doc.line(n).text.trim();
      if (!t) continue;
      if (t === `\\end{${name}}`) return false;
      break;
    }
    const indent = line.text.match(/^\s*/)![0];
    const end = rest.startsWith("}") ? from + 1 : from;
    const insert = `}\n${indent}  \n${indent}\\end{${name}}`;
    view.dispatch({ changes: { from, to: end, insert }, selection: { anchor: from + 2 + indent.length + 2 }, userEvent: "input.type" });
    return true;
  });
}

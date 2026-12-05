"use client";
import { useMemo, useState } from "react";
import { Check, Controls, Panel, Segmented, type ToolProps } from "./kit";
import { CodeOut } from "./_design-2/ui";

type Opt = { id: string; group: "base" | "type" | "media" | "forms" | "a11y"; css: (w: (sel: string) => string) => string };

// Each option is one small, well-known modern reset rule. `w` wraps selectors in :where() when zero specificity is on.
const OPTS: Opt[] = [
  { id: "boxSizing", group: "base", css: (w) => `${w("*, *::before, *::after")} {\n  box-sizing: border-box;\n}` },
  { id: "margin", group: "base", css: (w) => `${w("*")} {\n  margin: 0;\n}` },
  { id: "padding", group: "base", css: (w) => `${w("*")} {\n  padding: 0;\n}` },
  { id: "textSize", group: "base", css: (w) => `${w("html")} {\n  -moz-text-size-adjust: none;\n  -webkit-text-size-adjust: none;\n  text-size-adjust: none;\n}` },
  { id: "fullHeight", group: "base", css: (w) => `${w("html, body")} {\n  height: 100%;\n}` },
  { id: "bodyLine", group: "type", css: (w) => `${w("body")} {\n  line-height: 1.5;\n  -webkit-font-smoothing: antialiased;\n}` },
  { id: "headingLine", group: "type", css: (w) => `${w("h1, h2, h3, h4, h5, h6, button, input, label")} {\n  line-height: 1.1;\n}` },
  { id: "textWrap", group: "type", css: (w) => `${w("h1, h2, h3, h4, h5, h6")} {\n  text-wrap: balance;\n}\n\n${w("p, li, figcaption")} {\n  text-wrap: pretty;\n}` },
  { id: "overflowWrap", group: "type", css: (w) => `${w("p, h1, h2, h3, h4, h5, h6")} {\n  overflow-wrap: break-word;\n}` },
  { id: "headingSize", group: "type", css: (w) => `${w("h1, h2, h3, h4, h5, h6")} {\n  font-size: inherit;\n  font-weight: inherit;\n}` },
  { id: "links", group: "type", css: (w) => `${w("a")} {\n  color: inherit;\n  text-decoration-skip-ink: auto;\n}\n\n${w("a:not([class])")} {\n  text-decoration-thickness: max(0.08em, 1px);\n  text-underline-offset: 0.15em;\n}` },
  { id: "lists", group: "type", css: (w) => `${w("ul[role='list'], ol[role='list']")} {\n  list-style: none;\n}` },
  { id: "media", group: "media", css: (w) => `${w("img, picture, video, canvas, svg")} {\n  display: block;\n  max-width: 100%;\n}` },
  { id: "imgHeight", group: "media", css: (w) => `${w("img, video")} {\n  height: auto;\n}` },
  { id: "tables", group: "media", css: (w) => `${w("table")} {\n  border-collapse: collapse;\n  border-spacing: 0;\n}` },
  { id: "fonts", group: "forms", css: (w) => `${w("input, button, textarea, select")} {\n  font: inherit;\n  color: inherit;\n  letter-spacing: inherit;\n}` },
  { id: "buttons", group: "forms", css: (w) => `${w("button, [role='button']")} {\n  cursor: pointer;\n  background: none;\n  border: 0;\n}` },
  { id: "textarea", group: "forms", css: (w) => `${w("textarea:not([rows])")} {\n  min-height: 10em;\n  resize: vertical;\n}` },
  { id: "root", group: "a11y", css: (w) => `${w("#root, #__next")} {\n  isolation: isolate;\n}` },
  { id: "hidden", group: "a11y", css: (w) => `${w("[hidden]:not([hidden='until-found'])")} {\n  display: none !important;\n}` },
  { id: "focus", group: "a11y", css: (w) => `${w(":focus-visible")} {\n  outline: 2px solid currentColor;\n  outline-offset: 2px;\n}` },
  { id: "anchors", group: "a11y", css: (w) => `${w(":target")} {\n  scroll-margin-block: 5ex;\n}` },
  {
    id: "motion",
    group: "a11y",
    css: () =>
      `@media (prefers-reduced-motion: reduce) {\n  *, *::before, *::after {\n    animation-duration: 0.01ms !important;\n    animation-iteration-count: 1 !important;\n    transition-duration: 0.01ms !important;\n    scroll-behavior: auto !important;\n  }\n}`,
  },
  { id: "smoothScroll", group: "a11y", css: () => `@media (prefers-reduced-motion: no-preference) {\n  html {\n    interpolate-size: allow-keywords;\n    scroll-behavior: smooth;\n  }\n}` },
];

const PRESETS: Record<string, string[]> = {
  minimal: ["boxSizing", "margin", "bodyLine", "media", "fonts"],
  modern: ["boxSizing", "margin", "textSize", "bodyLine", "headingLine", "textWrap", "overflowWrap", "media", "imgHeight", "fonts", "textarea", "root", "lists", "links", "anchors", "motion", "hidden"],
  full: OPTS.map((o) => o.id),
};

const GROUPS = ["base", "type", "media", "forms", "a11y"] as const;

function minify(css: string) {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\s*([{}:;,>])\s*/g, "$1")
    .replace(/;}/g, "}")
    .replace(/\s+/g, " ")
    .trim();
}

export default function CssResetGenerator({ t, c }: ToolProps) {
  const [on, setOn] = useState<Set<string>>(new Set(PRESETS.modern));
  const [where, setWhere] = useState(false);
  const [comments, setComments] = useState(true);
  const [layer, setLayer] = useState(false);
  const [mini, setMini] = useState(false);
  const preset = Object.keys(PRESETS).find((k) => PRESETS[k].length === on.size && PRESETS[k].every((id) => on.has(id))) ?? "custom";

  const css = useMemo(() => {
    const w = (sel: string) => (where ? `:where(${sel})` : sel);
    const blocks = OPTS.filter((o) => on.has(o.id)).map((o) => (comments ? `/* ${t[o.id]} */\n` : "") + o.css(w));
    let out = blocks.join("\n\n");
    if (layer) out = `@layer reset {\n${out.replace(/^/gm, "  ").replace(/^\s+$/gm, "")}\n}`;
    if (comments && !mini) out = `/* ${t.header} */\n\n${out}`;
    return mini ? minify(out) : out;
  }, [on, where, comments, layer, mini, t]);

  const toggle = (id: string, v: boolean) => {
    const n = new Set(on);
    if (v) n.add(id);
    else n.delete(id);
    setOn(n);
  };

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          label={t.preset}
          showLabel
          value={preset}
          onChange={(v) => v !== "custom" && setOn(new Set(PRESETS[v]))}
          options={[
            { value: "minimal", label: t.minimal },
            { value: "modern", label: t.modern },
            { value: "full", label: t.full },
            { value: "custom", label: t.custom },
          ]}
        />
        <Check label={t.where} v={where} set={setWhere} />
        <Check label={t.layer} v={layer} set={setLayer} />
        <Check label={t.comments} v={comments} set={setComments} />
        <Check label={t.minify} v={mini} set={setMini} />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,380px)_1fr]">
        <Panel className="space-y-4">
          {GROUPS.map((g) => (
            <fieldset key={g} className="space-y-0.5">
              <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-text-tertiary">{t[`g_${g}`]}</legend>
              {OPTS.filter((o) => o.group === g).map((o) => (
                <div key={o.id}>
                  <Check label={t[o.id]} v={on.has(o.id)} set={(v) => toggle(o.id, v)} />
                </div>
              ))}
            </fieldset>
          ))}
          <p className="text-xs text-text-tertiary">{t.whereHint}</p>
        </Panel>
        <CodeOut code={css} c={c} label={`reset.css (${on.size})`} filename={mini ? "reset.min.css" : "reset.css"} maxH="max-h-[720px]" />
      </div>
    </div>
  );
}

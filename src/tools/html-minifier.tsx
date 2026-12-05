"use client";
import { useMemo, useState } from "react";
import { Check, Stat, Stats, baseName, formatBytes, type ToolProps } from "./kit";
import { TwoPane, useDeferred } from "./_developer-2/ui";
import { minifyHtml, type MinifyOpts } from "./_developer-2/html";

const SAMPLE = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <title>Demo page</title>
    <!-- Main styles -->
    <style type="text/css">
      body {
        margin: 0px;
        font-family: system-ui, sans-serif;
        color: #333333;
      }
    </style>
  </head>
  <body>
    <form method="get" action="/search">
      <input type="text" name="q" required="required">
      <button   class="  button   primary " disabled="disabled">Search</button>
    </form>
    <pre>
  whitespace   here
  is kept
    </pre>
    <script type="text/javascript">
      // Say hello
      console.log("Hello, world");
    </script>
  </body>
</html>`;

export default function HtmlMinifier({ t, c }: ToolProps) {
  const [input, setInput] = useState(SAMPLE);
  const [name, setName] = useState("minified.html");
  const [o, setO] = useState<MinifyOpts>({ comments: true, whitespace: true, unquote: false, collapseBool: true, dropDefaults: true, css: true, js: true });
  const src = useDeferred(input, input.length > 200_000);
  const out = useMemo(() => (src.trim() ? minifyHtml(src, o) : ""), [src, o]);
  const before = new Blob([input]).size;
  const after = new Blob([out]).size;
  const flag = (k: keyof MinifyOpts, label: string) => <Check label={label} v={o[k]} set={(v) => setO({ ...o, [k]: v })} />;
  return (
    <div className="space-y-4">
      <TwoPane
        example={{ label: t.example, value: SAMPLE }}
        file={{
          label: t.openFile,
          accept: ".html,.htm,.xhtml,.txt,text/html",
          onFile: async (f) => {
            setInput(await f.text());
            setName(`${baseName(f.name)}.min.html`);
          },
        }}
        c={c}
        input={input}
        setInput={setInput}
        output={out}
        inputLabel="HTML"
        outputLabel={t.minified}
        outName={name}
        ltr="both"
        minH="min-h-96"
        controls={
          <div className="flex flex-wrap gap-x-5">
            {flag("comments", t.comments)}
            {flag("whitespace", t.whitespace)}
            {flag("collapseBool", t.collapseBool)}
            {flag("dropDefaults", t.dropDefaults)}
            {flag("unquote", t.unquote)}
            {flag("css", t.css)}
            {flag("js", t.js)}
          </div>
        }
        below={
          <div className="space-y-2">
            <Stats>
              <Stat label={t.before} value={formatBytes(before)} />
              <Stat label={t.after} value={formatBytes(after)} />
              <Stat label={t.saved} value={before ? `${Math.max(0, Math.round((1 - after / before) * 100))}%` : "-"} />
            </Stats>
            <p className="text-xs text-text-tertiary">{t.note}</p>
          </div>
        }
      />
    </div>
  );
}

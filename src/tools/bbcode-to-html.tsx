"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Check, Controls, Panel, Segmented, type ToolProps } from "./kit";
import { bbcodeToHtml, htmlToBbcode } from "./_web-dev-3/bbcode";
import { TwoPane } from "./_text-3/ui";

const BB = `[h2]Release notes[/h2]
[b]Bold[/b], [i]italic[/i], [u]underline[/u] and [s]struck[/s] text.
[color=#d9480f]Orange words[/color] at [size=150]150% size[/size].
Visit [url=https://nifkit.com]Nifkit[/url] or mail [email]hello@example.com[/email].

[quote=Ada]Code is poetry.[/quote]
[list]
[*]First item
[*]Second item with [b]bold[/b]
[/list]
[list=1]
[*]Step one
[*]Step two
[/list]
[code]const x = "<b>not parsed</b>";[/code]
[spoiler=Answer]42[/spoiler]`;

const HTML = `<h2>Release notes</h2>
<p><strong>Bold</strong>, <em>italic</em> and <a href="https://nifkit.com">a link</a>.</p>
<blockquote><cite>Ada wrote:</cite> Code is poetry.</blockquote>
<ul><li>First</li><li>Second</li></ul>
<pre><code>let a = 1;</code></pre>`;

export default function BbcodeToHtml({ t, c }: ToolProps) {
  const [dir, setDir] = useState<"bb" | "html">("bb");
  const [bb, setBb] = useState(BB);
  const [html, setHtml] = useState(HTML);
  const [br, setBr] = useState(true);
  const src = useDeferredValue(dir === "bb" ? bb : html);
  const r = useMemo(() => {
    if (dir === "bb") return bbcodeToHtml(src, br);
    try {
      return { html: htmlToBbcode(src), issues: [] as string[] };
    } catch (e) {
      return { html: "", issues: [String(e)] };
    }
  }, [src, dir, br]);
  return (
    <div className="space-y-4">
      <Controls>
        <Segmented label={t.direction} showLabel value={dir} onChange={setDir} options={[{ value: "bb", label: t.bbToHtml }, { value: "html", label: t.htmlToBb }]} />
        {dir === "bb" && <Check label={t.lineBreaks} v={br} set={setBr} />}
      </Controls>
      <TwoPane
        key={dir}
        value={dir === "bb" ? bb : html}
        set={dir === "bb" ? setBb : setHtml}
        output={r.html}
        c={c}
        mono
        inLabel={dir === "bb" ? "BBCode" : "HTML"}
        outLabel={dir === "bb" ? "HTML" : "BBCode"}
        openLabel={t.openFile}
        example={dir === "bb" ? BB : HTML}
        exampleLabel={t.example}
        outName={dir === "bb" ? "converted.html" : "converted.txt"}
        below={
          r.issues.length > 0 && (
            <ul className="mt-2 space-y-1 text-sm text-semantic-warning">
              {r.issues.map((x, i) => (
                <li key={i}>{x}</li>
              ))}
            </ul>
          )
        }
      />
      {dir === "bb" && (
        <Panel className="min-w-0">
          <h2 className="mb-2 text-sm font-medium text-text-primary">{t.preview}</h2>
          {/* Safe to render: the converter escapes all text and only emits a fixed tag set with checked URLs. */}
          <div className="bb-preview max-w-none break-words text-sm leading-6 text-text-primary [&_a]:text-brand-primary [&_a]:underline [&_blockquote]:my-2 [&_blockquote]:border-s-4 [&_blockquote]:border-border [&_blockquote]:ps-3 [&_blockquote]:text-text-secondary [&_cite]:block [&_cite]:text-xs [&_h1]:text-2xl [&_h1]:font-semibold [&_h2]:text-xl [&_h2]:font-semibold [&_h3]:text-lg [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:ps-6 [&_pre]:my-2 [&_pre]:overflow-auto [&_pre]:rounded-lg [&_pre]:bg-surface-section [&_pre]:p-2 [&_pre]:font-mono [&_pre]:text-[13px] [&_summary]:cursor-pointer [&_td]:border [&_td]:border-border [&_td]:px-2 [&_th]:border [&_th]:border-border [&_th]:px-2 [&_ul]:list-disc [&_ul]:ps-6" dangerouslySetInnerHTML={{ __html: r.html }} />
        </Panel>
      )}
    </div>
  );
}

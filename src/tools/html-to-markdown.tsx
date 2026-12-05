"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { MoreOptions, type ToolProps } from "./kit";
import { Transform } from "./_text/Transform";
import { htmlToMarkdown, type H2MOpts } from "./_text/htmlToMd";

export default function HtmlToMarkdown({ t, c }: ToolProps) {
  const [o, setO] = useState<H2MOpts>({
    headingStyle: "atx",
    bullet: "-",
    codeStyle: "fenced",
    em: "_",
    strong: "**",
    linkStyle: "inline",
  });
  const set =
    <K extends keyof H2MOpts>(k: K) =>
    (v: string) =>
      setO((p) => ({ ...p, [k]: v as H2MOpts[K] }));
  return (
    <Transform
      c={c}
      t={t}
      inputLabel="HTML"
      outputLabel={t.markdown}
      outName="converted.md"
      example={
        '<h1>Title</h1>\n<p>Some <strong>bold</strong> and <em>italic</em> text with <a href="https://example.com" onclick="steal()">a link</a>.</p>\n<ul>\n  <li>First</li>\n  <li>Second\n    <ol><li>Nested</li></ol>\n  </li>\n</ul>\n<pre><code class="language-js">const x = 1;</code></pre>\n<table><tr><th>Name</th><th>Qty</th></tr><tr><td>Apple</td><td>3</td></tr></table>'
      }
      controls={
        <>
          <Select
            label={t.headings}
            value={o.headingStyle}
            onChange={set("headingStyle")}
            containerClassName="w-44"
            options={[
              { value: "atx", label: "# ATX" },
              { value: "setext", label: t.setext },
            ]}
          />
          <Select
            label={t.bullets}
            value={o.bullet}
            onChange={set("bullet")}
            containerClassName="w-28"
            options={["-", "*", "+"].map((v) => ({ value: v, label: v }))}
          />
          <MoreOptions c={c} className="basis-full">
              <Select
                label={t.codeBlocks}
                value={o.codeStyle}
                onChange={set("codeStyle")}
                containerClassName="w-40"
                options={[
                  { value: "fenced", label: t.fenced },
                  { value: "indented", label: t.indented },
                ]}
              />
              <Select
                label={t.emphasis}
                value={o.em}
                onChange={set("em")}
                containerClassName="w-28"
                options={[
                  { value: "_", label: "_em_" },
                  { value: "*", label: "*em*" },
                ]}
              />
              <Select
                label={t.strong}
                value={o.strong}
                onChange={set("strong")}
                containerClassName="w-32"
                options={[
                  { value: "**", label: "**strong**" },
                  { value: "__", label: "__strong__" },
                ]}
              />
              <Select
                label={t.links}
                value={o.linkStyle}
                onChange={set("linkStyle")}
                containerClassName="w-40"
                options={[
                  { value: "inline", label: t.inline },
                  { value: "reference", label: t.reference },
                ]}
              />
          </MoreOptions>
        </>
      }
      transform={(s) => htmlToMarkdown(s, o)}
    />
  );
}

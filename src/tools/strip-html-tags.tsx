"use client";
import { useState } from "react";
import { Check, MoreOptions, type ToolProps } from "./kit";
import { Transform } from "./_text/Transform";

const BLOCKS = "address,article,aside,blockquote,dd,div,dl,dt,fieldset,figcaption,figure,footer,form,h1,h2,h3,h4,h5,h6,header,hr,li,main,nav,ol,p,pre,section,table,tr,ul";

function strip(html: string, o: { breaks: boolean; links: boolean; images: boolean; lists: boolean; collapse: boolean }) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script,style,noscript,template,head,svg,iframe,object").forEach((n) => n.remove());
  if (o.links)
    doc.querySelectorAll("a[href]").forEach((a) => {
      const href = a.getAttribute("href")!;
      if (href && !href.startsWith("#") && !/^javascript:/i.test(href) && a.textContent?.trim() !== href) a.append(` (${href})`);
    });
  if (o.images) doc.querySelectorAll("img[alt]").forEach((img) => img.replaceWith(`[${img.getAttribute("alt")}]`));
  if (o.lists) {
    doc.querySelectorAll("ul > li").forEach((li) => li.prepend("- "));
    doc.querySelectorAll("ol").forEach((ol) => {
      let n = parseInt(ol.getAttribute("start") ?? "1", 10) || 1;
      ol.querySelectorAll(":scope > li").forEach((li) => li.prepend(`${n++}. `));
    });
  }
  if (o.breaks) {
    doc.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
    doc.querySelectorAll("td,th").forEach((td) => td.append("\t"));
    doc.querySelectorAll(BLOCKS).forEach((el) => {
      el.before("\n");
      el.after("\n");
    });
    doc.querySelectorAll("p,h1,h2,h3,h4,h5,h6,blockquote,pre,table,ul,ol").forEach((el) => el.after("\n"));
  }
  let text = doc.body.textContent ?? "";
  if (!o.breaks) text = text.replace(/\s+/g, " ");
  else
    text = text
      .split("\n")
      .map((l) => (o.collapse ? l.replace(/[ \t ]+/g, " ").trim() : l.replace(/\s+$/, "")))
      .join("\n")
      .replace(/\n{3,}/g, "\n\n");
  return text.trim();
}

export default function StripHtmlTags({ t, c }: ToolProps) {
  const [breaks, setBreaks] = useState(true);
  const [links, setLinks] = useState(false);
  const [images, setImages] = useState(false);
  const [lists, setLists] = useState(true);
  const [collapse, setCollapse] = useState(true);
  return (
    <Transform
      c={c}
      t={t}
      example={'<h1>Hello &amp; welcome</h1>\n<p>This is <strong>bold</strong> and <a href="https://example.com">a link</a>.</p>\n<ul><li>One</li><li>Two</li></ul>\n<script>alert(1)</script>'}
      outName="plain-text.txt"
      controls={
        <>
          <Check label={t.keepBreaks} v={breaks} set={setBreaks} />
          <Check label={t.links} v={links} set={setLinks} />
          <MoreOptions c={c} className="basis-full">
            <Check label={t.lists} v={lists} set={setLists} />
            <Check label={t.images} v={images} set={setImages} />
            <Check label={t.collapse} v={collapse} set={setCollapse} />
          </MoreOptions>
        </>
      }
      transform={(s) => strip(s, { breaks, links, images, lists, collapse })}
    />
  );
}

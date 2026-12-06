// HTML (or pasted rich text) to plain text, in the browser (DOMParser). Used by remove-formatting.

const BLOCKS = "address,article,aside,blockquote,dd,div,dl,dt,fieldset,figcaption,figure,footer,form,h1,h2,h3,h4,h5,h6,header,hr,li,main,nav,ol,p,pre,section,table,tr,ul";

export function htmlToText(html: string, o: { keepLinks: boolean; keepLists: boolean }): string {
  // The static export renders the sample on the server, where DOMParser does not exist: a rough strip until hydration.
  if (typeof DOMParser === "undefined") return html.replace(/<(br|\/p|\/li|\/h\d|\/div)\b[^>]*>/gi, "\n").replace(/<[^>]*>/g, "").replace(/\n{3,}/g, "\n\n").trim();
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script,style,noscript,template,head,svg,iframe,object,meta,link,title").forEach((n) => n.remove());
  // Word and Google Docs paste comments and conditional blocks.
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_COMMENT);
  const comments: Node[] = [];
  while (walker.nextNode()) comments.push(walker.currentNode);
  comments.forEach((n) => n.parentNode?.removeChild(n));
  if (o.keepLinks)
    doc.querySelectorAll("a[href]").forEach((a) => {
      const href = a.getAttribute("href") ?? "";
      if (href && !href.startsWith("#") && !/^javascript:/i.test(href) && a.textContent?.trim() !== href) a.append(` (${href})`);
    });
  doc.querySelectorAll("img[alt]").forEach((img) => img.replaceWith(img.getAttribute("alt") ?? ""));
  if (o.keepLists) {
    doc.querySelectorAll("ul > li").forEach((li) => li.prepend("- "));
    doc.querySelectorAll("ol").forEach((ol) => {
      let n = parseInt(ol.getAttribute("start") ?? "1", 10) || 1;
      ol.querySelectorAll(":scope > li").forEach((li) => li.prepend(`${n++}. `));
    });
  }
  doc.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
  doc.querySelectorAll("td,th").forEach((td) => td.append("\t"));
  doc.querySelectorAll(BLOCKS).forEach((el) => {
    el.before("\n");
    el.after("\n");
  });
  doc.querySelectorAll("p,h1,h2,h3,h4,h5,h6,blockquote,pre,table,ul,ol").forEach((el) => el.after("\n"));
  return (doc.body.textContent ?? "")
    .split("\n")
    .map((l) => l.replace(/[ \t]+$/, "").replace(/^[ ]+/, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

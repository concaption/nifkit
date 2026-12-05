// XML minifier: a single-pass tokenizer, no DOM. Keeps CDATA, attribute values and xml:space="preserve" content intact.

export type XmlMinOptions = {
  removeComments: boolean;
  /** Drop text nodes that are only whitespace (indentation between tags). */
  removeWhitespace: boolean;
  /** Collapse runs of whitespace inside text to one space. */
  collapseText: boolean;
  removeDeclaration: boolean;
  removeProcessing: boolean;
  /** Turn <a></a> into <a/>. */
  selfClose: boolean;
};

/** Normalize the inside of a start/end tag: one space between attributes, none around "=". */
function tidyTag(tag: string) {
  let out = "";
  let q = "";
  let space = false;
  for (let i = 0; i < tag.length; i++) {
    const ch = tag[i];
    if (q) {
      out += ch;
      if (ch === q) q = "";
      continue;
    }
    if (ch === '"' || ch === "'") {
      if (space && !out.endsWith("=")) out += " ";
      space = false;
      q = ch;
      out += ch;
      continue;
    }
    if (/\s/.test(ch)) {
      space = true;
      continue;
    }
    if (ch === "=" || ch === ">" || ((ch === "/" || ch === "?") && tag[i + 1] === ">")) {
      space = false;
      out += ch;
      continue;
    }
    if (space && !out.endsWith("=") && !out.endsWith("<") && !out.endsWith("</")) out += " ";
    space = false;
    out += ch;
  }
  return out;
}

const nameOf = (tag: string) => /^<\/?\s*([^\s/>]+)/.exec(tag)?.[1] ?? "";

export function minifyXml(src: string, o: XmlMinOptions): string {
  const out: string[] = [];
  const preserve: boolean[] = [false];
  let i = 0;
  const n = src.length;
  // BOM
  if (src.charCodeAt(0) === 0xfeff) i = 1;
  while (i < n) {
    if (src[i] === "<") {
      if (src.startsWith("<!--", i)) {
        const end = src.indexOf("-->", i + 4);
        const stop = end < 0 ? n : end + 3;
        if (!o.removeComments) out.push(src.slice(i, stop));
        i = stop;
        continue;
      }
      if (src.startsWith("<![CDATA[", i)) {
        const end = src.indexOf("]]>", i + 9);
        const stop = end < 0 ? n : end + 3;
        out.push(src.slice(i, stop));
        i = stop;
        continue;
      }
      if (src.startsWith("<?", i)) {
        const end = src.indexOf("?>", i + 2);
        const stop = end < 0 ? n : end + 2;
        const pi = src.slice(i, stop);
        const isDecl = /^<\?xml[\s?]/i.test(pi);
        if (!(isDecl ? o.removeDeclaration : o.removeProcessing)) out.push(isDecl ? tidyTag(pi) : pi);
        i = stop;
        continue;
      }
      if (src.startsWith("<!", i)) {
        // DOCTYPE (may hold an internal subset in [ ]).
        let j = i + 2;
        let depth = 0;
        let q = "";
        for (; j < n; j++) {
          const ch = src[j];
          if (q) {
            if (ch === q) q = "";
          } else if (ch === '"' || ch === "'") q = ch;
          else if (ch === "[") depth++;
          else if (ch === "]") depth--;
          else if (ch === ">" && depth <= 0) break;
        }
        out.push(src.slice(i, j + 1).replace(/\s+/g, " "));
        i = j + 1;
        continue;
      }
      // Element tag: find the closing ">" outside quotes.
      let j = i + 1;
      let q = "";
      for (; j < n; j++) {
        const ch = src[j];
        if (q) {
          if (ch === q) q = "";
        } else if (ch === '"' || ch === "'") q = ch;
        else if (ch === ">") break;
      }
      if (j >= n) throw new Error(`Unclosed tag starting at character ${i + 1}`);
      const raw = src.slice(i, j + 1);
      const tag = tidyTag(raw);
      const closing = tag.startsWith("</");
      const selfClosing = tag.endsWith("/>");
      if (closing) {
        if (preserve.length > 1) preserve.pop();
        const last = out[out.length - 1];
        if (o.selfClose && last && !last.startsWith("</") && !last.endsWith("/>") && last.startsWith("<") && !last.startsWith("<!") && !last.startsWith("<?") && nameOf(last) === nameOf(tag)) {
          out[out.length - 1] = last.slice(0, -1) + "/>";
        } else out.push(tag);
      } else {
        out.push(tag);
        if (!selfClosing) {
          const sp = /\sxml:space\s*=\s*["'](preserve|default)["']/.exec(raw);
          preserve.push(sp ? sp[1] === "preserve" : preserve[preserve.length - 1]);
        }
      }
      i = j + 1;
      continue;
    }
    // Text up to the next "<".
    let j = src.indexOf("<", i);
    if (j < 0) j = n;
    let text = src.slice(i, j);
    const keep = preserve[preserve.length - 1];
    if (!keep) {
      if (!text.trim()) text = o.removeWhitespace ? "" : text;
      else if (o.collapseText) text = text.replace(/\s+/g, " ");
    }
    if (text) out.push(text);
    i = j;
  }
  return out.join("");
}

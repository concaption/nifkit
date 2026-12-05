// A small HTML checker: tokenizer + open-element stack that follows the HTML parsing rules closely enough to
// report unclosed and stray tags, invalid nesting, duplicate ids, duplicate attributes, obsolete markup and
// common accessibility misses. Messages are `t` keys (prefixed h_).
import type { Issue } from "./ui";

const VOID = new Set("area base br col embed hr img input link meta source track wbr param keygen".split(" "));
const RAW = new Set(["script", "style"]);
const RCDATA = new Set(["textarea", "title"]);
const OPTIONAL_END = new Set("p li dt dd option optgroup tr td th thead tbody tfoot colgroup caption rp rt rb rtc html head body".split(" "));
const CLOSES_P = new Set(
  "address article aside blockquote details dialog div dl fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr main menu nav ol p pre search section table ul".split(" "),
);
const INLINE = new Set("span b i em strong small code label abbr cite q sub sup u s mark time kbd var samp dfn bdi bdo data".split(" "));
const BLOCK = new Set("address article aside blockquote details dialog div dl fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr main nav ol p pre section table ul li".split(" "));
const INTERACTIVE = new Set("a button details embed iframe label select textarea".split(" "));
const OBSOLETE = new Set("acronym applet basefont bgsound big blink center dir font frame frameset isindex keygen listing marquee menuitem multicol nextid nobr noembed noframes plaintext rb rtc spacer strike tt xmp".split(" "));
const PRESENTATIONAL = new Set(["align", "bgcolor", "valign", "border", "cellpadding", "cellspacing", "hspace", "vspace", "frameborder", "marginwidth", "marginheight", "nowrap", "background"]);
const KNOWN = new Set(
  (
    "a abbr address area article aside audio b base bdi bdo blockquote body br button canvas caption cite code col colgroup data datalist dd del details dfn dialog div dl dt em embed fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 head header hgroup hr html i iframe img input ins kbd label legend li link main map mark menu meta meter nav noscript object ol optgroup option output p param picture pre progress q rp rt ruby s samp script search section select slot small source span strong style sub summary sup table tbody td template textarea tfoot th thead time title tr track u ul var video wbr svg math portal fencedframe selectedcontent"
  ).split(" "),
);
const HEADINGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);

type El = { name: string; line: number; col: number; foreign: boolean };

export type HtmlStats = { elements: number; maxDepth: number; ids: number; full: boolean };

export function checkHtml(src: string, opts: { a11y: boolean; practice: boolean; fragment: "auto" | "yes" | "no" }) {
  const issues: Issue[] = [];
  const lineStarts = [0];
  for (let i = 0; i < src.length; i++) if (src.charCodeAt(i) === 10) lineStarts.push(i + 1);
  const pos = (off: number) => {
    let lo = 0,
      hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= off) lo = mid;
      else hi = mid - 1;
    }
    return { line: lo + 1, col: off - lineStarts[lo] + 1 };
  };
  const add = (severity: Issue["severity"], code: string, off: number, vars: Record<string, string | number> = {}) => issues.push({ severity, code, vars, ...pos(off) });

  const stack: El[] = [];
  const ids = new Map<string, number>();
  const labelFor: [string, number][] = [];
  const ariaRefs: [string, string, number][] = [];
  let lastClosedP: { line: number; by: string } | null = null;
  let elements = 0;
  let maxDepth = 0;
  let doctype = false;
  let sawHtml: { off: number; lang: boolean } | null = null;
  let sawTitle = false;
  let sawCharset = false;
  let sawHead = false;
  const has = (n: string) => stack.some((e) => e.name === n);
  const top = () => stack[stack.length - 1];
  const inForeign = () => stack.some((e) => e.name === "svg" || e.name === "math");

  const popUntil = (pred: (e: El) => boolean, stopAt: Set<string>) => {
    for (let k = stack.length - 1; k >= 0; k--) {
      const e = stack[k];
      if (stopAt.has(e.name)) return;
      if (pred(e)) {
        stack.length = k;
        return;
      }
    }
  };

  let i = 0;
  while (i < src.length) {
    const lt = src.indexOf("<", i);
    if (lt < 0) break;
    i = lt;
    if (src.startsWith("<!--", i)) {
      const end = src.indexOf("-->", i + 4);
      if (end < 0) {
        add("error", "h_unclosedComment", i);
        break;
      }
      if (src.slice(i + 4, end).includes("--")) add("warning", "h_doubleDash", i);
      i = end + 3;
      continue;
    }
    if (/^<!doctype/i.test(src.slice(i, i + 9))) {
      const end = src.indexOf(">", i);
      const body = src.slice(i, end < 0 ? undefined : end + 1);
      if (stack.length || elements) add("error", "h_lateDoctype", i);
      if (!/^<!doctype\s+html\s*>$/i.test(body)) add("info", "h_legacyDoctype", i);
      doctype = true;
      i = end < 0 ? src.length : end + 1;
      continue;
    }
    if (src.startsWith("<![CDATA[", i)) {
      const end = src.indexOf("]]>", i);
      if (!inForeign()) add("error", "h_cdata", i);
      i = end < 0 ? src.length : end + 3;
      continue;
    }
    if (src[i + 1] === "!" || src[i + 1] === "?") {
      const end = src.indexOf(">", i);
      add("error", "h_bogusComment", i);
      i = end < 0 ? src.length : end + 1;
      continue;
    }
    const endTag = src[i + 1] === "/";
    const nameM = /^[a-zA-Z][a-zA-Z0-9:-]*/.exec(src.slice(i + (endTag ? 2 : 1), i + 80));
    if (!nameM) {
      if (endTag && src[i + 2] === ">") add("error", "h_emptyEnd", i);
      i++;
      continue;
    }
    const rawName = nameM[0];
    const foreign = inForeign();
    const name = foreign ? rawName : rawName.toLowerCase();
    const lname = rawName.toLowerCase();
    // Scan attributes up to the closing ">"
    let j = i + (endTag ? 2 : 1) + rawName.length;
    const attrs = new Map<string, string>();
    let selfClose = false;
    let broken = false;
    for (;;) {
      while (j < src.length && /\s/.test(src[j])) j++;
      if (j >= src.length) {
        add("error", "h_unclosedTag", i, { tag: rawName });
        broken = true;
        break;
      }
      if (src[j] === ">") {
        j++;
        break;
      }
      if (src[j] === "/" && src[j + 1] === ">") {
        selfClose = true;
        j += 2;
        break;
      }
      if (src[j] === "<") {
        add("error", "h_unclosedTag", i, { tag: rawName });
        broken = true;
        break;
      }
      const am = /^[^\s"'>/=]+/.exec(src.slice(j, j + 200));
      if (!am) {
        if (src[j] === "/") {
          j++;
          continue;
        }
        add("error", "h_badAttr", j);
        j++;
        continue;
      }
      const aName = foreign ? am[0] : am[0].toLowerCase();
      const aStart = j;
      j += am[0].length;
      while (j < src.length && /\s/.test(src[j])) j++;
      let value = "";
      if (src[j] === "=") {
        j++;
        while (j < src.length && /\s/.test(src[j])) j++;
        const q = src[j];
        if (q === '"' || q === "'") {
          const close = src.indexOf(q, j + 1);
          const gt = src.indexOf(">", j + 1);
          if (close < 0) {
            add("error", "h_unclosedQuote", aStart, { attr: aName });
            j = src.length;
            broken = true;
            break;
          }
          if (/\n/.test(src.slice(j + 1, close)) && gt >= 0 && gt < close && /<[a-zA-Z/]/.test(src.slice(j + 1, close))) add("warning", "h_suspectQuote", aStart, { attr: aName });
          value = src.slice(j + 1, close);
          j = close + 1;
          if (j < src.length && !/[\s>/]/.test(src[j])) add("error", "h_noSpaceAttr", j);
        } else {
          const vm = /^[^\s>]+/.exec(src.slice(j, j + 2000));
          value = vm ? vm[0] : "";
          if (/["'=<`]/.test(value)) add("warning", "h_unquotedChars", aStart, { attr: aName });
          if (value.endsWith("/") && src[j + value.length] === ">") value = value.slice(0, -1);
          j += vm ? vm[0].length : 0;
        }
      }
      if (attrs.has(aName)) add("error", "h_dupAttr", aStart, { attr: aName, tag: rawName });
      else attrs.set(aName, value);
    }
    const tagOff = i;
    i = j;

    if (endTag) {
      if (attrs.size) add("error", "h_endAttrs", tagOff, { tag: rawName });
      if (VOID.has(lname) && !foreign) {
        if (lname !== "br") add("error", "h_voidEnd", tagOff, { tag: lname });
        continue;
      }
      const idx = (() => {
        for (let k = stack.length - 1; k >= 0; k--) if ((foreign ? stack[k].name : stack[k].name.toLowerCase()) === name || stack[k].name.toLowerCase() === lname) return k;
        return -1;
      })();
      if (idx < 0) {
        if (lname === "p") {
          if (lastClosedP) add("error", "h_strayPBy", tagOff, { by: lastClosedP.by, line: lastClosedP.line });
          else add("error", "h_strayP", tagOff);
        } else if (!["html", "head", "body"].includes(lname)) add("error", "h_stray", tagOff, { tag: rawName });
        continue;
      }
      for (let k = stack.length - 1; k > idx; k--) {
        const e = stack[k];
        if (!OPTIONAL_END.has(e.name) && !e.foreign) add("error", "h_unclosedBefore", tagOff, { tag: e.name, line: e.line, end: rawName });
      }
      stack.length = idx;
      continue;
    }

    // Start tag
    elements++;
    if (!foreign && lname !== "svg" && lname !== "math") {
      if (OBSOLETE.has(lname)) add("error", "h_obsolete", tagOff, { tag: lname });
      else if (!KNOWN.has(lname) && !lname.includes("-")) add("error", "h_unknown", tagOff, { tag: rawName });
      // Implied end tags
      if (CLOSES_P.has(lname)) {
        for (let k = stack.length - 1; k >= 0; k--) {
          const e = stack[k];
          if (e.name === "p") {
            if (lname !== "p") {
              add("warning", "h_closesP", tagOff, { tag: lname, line: e.line });
              lastClosedP = { line: e.line, by: lname };
            }
            stack.length = k;
            break;
          }
          if (!OPTIONAL_END.has(e.name) || ["li", "dd", "dt", "td", "th", "tr", "caption"].includes(e.name) || e.name === "button") break;
        }
      }
      if (lname === "li") popUntil((e) => e.name === "li", new Set(["ul", "ol", "menu"]));
      if (lname === "dt" || lname === "dd") popUntil((e) => e.name === "dt" || e.name === "dd", new Set(["dl"]));
      if (lname === "option") popUntil((e) => e.name === "option", new Set(["select", "datalist", "optgroup"]));
      if (lname === "optgroup") popUntil((e) => e.name === "optgroup" || e.name === "option", new Set(["select"]));
      if (lname === "td" || lname === "th") popUntil((e) => e.name === "td" || e.name === "th", new Set(["tr", "table"]));
      if (lname === "tr") popUntil((e) => e.name === "tr", new Set(["table", "thead", "tbody", "tfoot"]));
      if (["thead", "tbody", "tfoot"].includes(lname)) popUntil((e) => ["thead", "tbody", "tfoot"].includes(e.name), new Set(["table"]));
      if (["body"].includes(lname)) popUntil((e) => e.name === "head", new Set(["html"]));

      const parent = top()?.name;
      // Nesting rules
      if (lname === "a" && has("a")) add("error", "h_nestedA", tagOff);
      if (lname === "form" && has("form")) add("error", "h_nestedForm", tagOff);
      if ((INTERACTIVE.has(lname) || (lname === "input" && attrs.get("type") !== "hidden")) && (has("button") || (lname !== "a" && has("a")))) add("error", "h_interactiveIn", tagOff, { tag: lname, parent: has("button") ? "button" : "a" });
      if (HEADINGS.has(lname) && stack.some((e) => HEADINGS.has(e.name))) add("error", "h_nestedHeading", tagOff, { tag: lname });
      if (lname === "li" && parent !== "ul" && parent !== "ol" && parent !== "menu" && parent !== "template") add("error", "h_liParent", tagOff);
      if ((lname === "dt" || lname === "dd") && parent !== "dl" && parent !== "div" && parent !== "template") add("error", "h_dtParent", tagOff, { tag: lname });
      if (lname === "tr" && !["table", "thead", "tbody", "tfoot", "template"].includes(parent ?? "")) add("error", "h_trParent", tagOff);
      if ((lname === "td" || lname === "th") && parent !== "tr" && parent !== "template") add("error", "h_tdParent", tagOff, { tag: lname });
      if (lname === "option" && !["select", "datalist", "optgroup", "template"].includes(parent ?? "")) add("error", "h_optionParent", tagOff);
      if (parent && (parent === "ul" || parent === "ol") && !["li", "script", "template"].includes(lname)) add("error", "h_listChild", tagOff, { tag: lname, parent });
      if (parent === "table" && !["caption", "colgroup", "thead", "tbody", "tfoot", "tr", "script", "template", "style"].includes(lname)) add("error", "h_tableChild", tagOff, { tag: lname });
      if (BLOCK.has(lname) && parent && INLINE.has(parent)) add("warning", "h_blockInInline", tagOff, { tag: lname, parent });
      if (["html", "head", "body"].includes(lname) && has(lname)) add("error", "h_dupStructural", tagOff, { tag: lname });

      // Document facts
      if (lname === "html") sawHtml = { off: tagOff, lang: attrs.has("lang") };
      if (lname === "head") sawHead = true;
      if (lname === "title") sawTitle = true;
      if (lname === "meta" && (attrs.has("charset") || /content-type/i.test(attrs.get("http-equiv") ?? ""))) sawCharset = true;

      // Attribute checks
      if (opts.practice) for (const a of attrs.keys()) if (PRESENTATIONAL.has(a) && !(a === "border" && lname === "table")) add("warning", "h_presentational", tagOff, { attr: a, tag: lname });
      if (opts.practice && attrs.get("target") === "_blank" && attrs.has("href") && !/noopener|noreferrer/.test(attrs.get("rel") ?? "")) add("info", "h_blankRel", tagOff);
      if (opts.practice && /^\s*javascript:/i.test(attrs.get("href") ?? "")) add("info", "h_jsHref", tagOff);
      if (opts.practice && lname === "a" && attrs.get("href") === "") add("warning", "h_emptyHref", tagOff);
      if (opts.practice) for (const a of attrs.keys()) if (/^on[a-z]+$/.test(a) && !KNOWN_EVENTS.has(a)) add("warning", "h_unknownEvent", tagOff, { attr: a });
      if (lname === "img" && !attrs.has("src") && !attrs.has("srcset")) add("error", "h_imgSrc", tagOff);
      if (lname === "a" && attrs.has("name") && opts.practice) add("info", "h_aName", tagOff);
      if (opts.a11y) {
        if (lname === "img" && !attrs.has("alt") && attrs.get("role") !== "presentation") add("error", "h_alt", tagOff);
        if (lname === "area" && attrs.has("href") && !attrs.has("alt")) add("error", "h_areaAlt", tagOff);
        if (lname === "input" && attrs.get("type") === "image" && !attrs.has("alt")) add("error", "h_inputImageAlt", tagOff);
        if ((lname === "iframe" || lname === "frame") && !attrs.has("title")) add("warning", "h_iframeTitle", tagOff);
        if (attrs.has("tabindex") && Number(attrs.get("tabindex")) > 0) add("warning", "h_tabindex", tagOff);
        if (lname === "html" && !attrs.has("lang")) add("warning", "h_lang", tagOff);
        if (lname === "meta" && attrs.get("name") === "viewport" && /user-scalable\s*=\s*no|maximum-scale\s*=\s*1(\.0)?\b/.test(attrs.get("content") ?? "")) add("warning", "h_zoom", tagOff);
        if (lname === "label" && attrs.has("for")) labelFor.push([attrs.get("for")!, tagOff]);
        for (const a of ["aria-labelledby", "aria-describedby", "aria-controls"]) if (attrs.has(a)) for (const ref of attrs.get(a)!.split(/\s+/).filter(Boolean)) ariaRefs.push([ref, a, tagOff]);
        if (lname === "button" && attrs.get("aria-label") === "") add("warning", "h_emptyAria", tagOff);
      }
    }
    // ids work everywhere, also in svg
    const id = attrs.get("id");
    if (id !== undefined) {
      if (id === "") add("error", "h_emptyId", tagOff);
      else if (/\s/.test(id)) add("error", "h_spaceId", tagOff, { id });
      else if (ids.has(id)) add("error", "h_dupId", tagOff, { id, line: pos(ids.get(id)!).line });
      else ids.set(id, tagOff);
    }

    if (VOID.has(lname) && !foreign) continue;
    if (selfClose && !foreign && lname !== "svg" && lname !== "math") {
      add("warning", "h_selfClose", tagOff, { tag: lname });
    }
    if (selfClose && (foreign || lname === "svg" || lname === "math")) continue;
    if (RAW.has(lname) || RCDATA.has(lname)) {
      const re = new RegExp(`</${lname}\\s*>`, "i");
      const m = re.exec(src.slice(i));
      if (!m) {
        add("error", "h_unclosed", tagOff, { tag: lname });
        i = src.length;
      } else i += m.index + m[0].length;
      continue;
    }
    const p = pos(tagOff);
    stack.push({ name: foreign ? rawName : lname, line: p.line, col: p.col, foreign });
    maxDepth = Math.max(maxDepth, stack.length);
  }
  for (const e of stack) if (!OPTIONAL_END.has(e.name)) issues.push({ severity: "error", code: "h_unclosed", vars: { tag: e.name }, line: e.line, col: e.col });

  const full = opts.fragment === "no" || (opts.fragment === "auto" && (doctype || !!sawHtml || sawHead));
  if (full) {
    if (!doctype) issues.push({ severity: "warning", code: "h_noDoctype", line: 1, col: 1 });
    if (!sawTitle) issues.push({ severity: "error", code: "h_noTitle", line: 1, col: 1 });
    if (!sawCharset) issues.push({ severity: "warning", code: "h_noCharset", line: 1, col: 1 });
    if (opts.a11y && !sawHtml) issues.push({ severity: "warning", code: "h_lang", line: 1, col: 1 });
  }
  for (const [ref, off] of labelFor) if (!ids.has(ref)) add("warning", "h_labelFor", off, { id: ref });
  for (const [ref, a, off] of ariaRefs) if (!ids.has(ref)) add("warning", "h_ariaRef", off, { id: ref, attr: a });
  issues.sort((a, b) => (a.line ?? 0) - (b.line ?? 0) || (a.col ?? 0) - (b.col ?? 0));
  const stats: HtmlStats = { elements, maxDepth, ids: ids.size, full };
  return { issues, stats };
}

const KNOWN_EVENTS = new Set(
  (
    "onabort onafterprint onanimationend onanimationiteration onanimationstart onauxclick onbeforeinput onbeforeprint onbeforeunload onblur oncancel oncanplay oncanplaythrough onchange onclick onclose oncontextmenu oncopy oncuechange oncut ondblclick ondrag ondragend ondragenter ondragleave ondragover ondragstart ondrop ondurationchange onemptied onended onerror onfocus onfocusin onfocusout onformdata onhashchange oninput oninvalid onkeydown onkeypress onkeyup onlanguagechange onload onloadeddata onloadedmetadata onloadstart onmessage onmousedown onmouseenter onmouseleave onmousemove onmouseout onmouseover onmouseup onoffline ononline onpagehide onpageshow onpaste onpause onplay onplaying onpointercancel onpointerdown onpointerenter onpointerleave onpointermove onpointerout onpointerover onpointerup onpopstate onprogress onratechange onreset onresize onscroll onscrollend onsearch onseeked onseeking onselect onselectionchange onselectstart onslotchange onstalled onstorage onsubmit onsuspend ontimeupdate ontoggle ontouchcancel ontouchend ontouchmove ontouchstart ontransitionend onunload onvolumechange onwaiting onwheel onbeforetoggle"
  ).split(" "),
);

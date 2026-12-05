// The editor's command layer over a contentEditable root. Selection is saved as linear offsets (text characters,
// one per <br>/<img>/page break and one per block start), so commands can rebuild DOM and put the caret back.
// Inline formatting: wrap the selected text in <span data-x-KEY="value"> and re-normalise the block (model.ts).
// Block/list operations: read the affected region into the block model, transform it, render it back.
import { HEADINGS, isEl, isText, LEAF_BLOCKS, Marks, tagOf, toHtml } from "./dom";
import { Align, Block, blocksToHtml, deriveMarks, inlineNodes, ListType, newListId, Para, PStyle, readBlocks, readInline, renderBlocks } from "./model";

type Tok = { k: "b" | "t" | "a"; node: Node; s: number; len: number };
export type Snap = { html: string; a: number; f: number };
export type XKey = "b" | "i" | "u" | "s" | "sup" | "sub" | "code" | "href" | "color" | "bg" | "size" | "font" | "clear";

const isAtom = (n: Node) => isEl(n) && (tagOf(n) === "br" || tagOf(n) === "img" || tagOf(n) === "hr" || (n as Element).getAttribute("contenteditable") === "false");
const isLeaf = (n: Node) => isEl(n) && LEAF_BLOCKS.has(tagOf(n));

export class Engine {
  undoStack: Snap[] = [];
  redoStack: Snap[] = [];
  private lastTyping = 0;
  private lastKind = "";
  savedRange: Range | null = null;
  constructor(
    public root: HTMLElement,
    public onChange: () => void,
  ) {}

  // ------------------------------------------------------------ linearisation
  tokens(): Tok[] {
    const out: Tok[] = [];
    let pos = 0;
    const walk = (n: Node) => {
      for (let c = n.firstChild; c; c = c.nextSibling) {
        if (isText(c)) {
          const len = c.length;
          out.push({ k: "t", node: c, s: pos, len });
          pos += len;
        } else if (isEl(c)) {
          if (isAtom(c)) {
            out.push({ k: "a", node: c, s: pos, len: 1 });
            pos += 1;
          } else if (isLeaf(c)) {
            out.push({ k: "b", node: c, s: pos, len: 1 });
            pos += 1;
            walk(c);
          } else walk(c);
        }
      }
    };
    walk(this.root);
    return out;
  }
  posOf(container: Node, offset: number, toks = this.tokens()): number {
    if (isText(container)) {
      const t = toks.find((x) => x.node === container);
      return t ? t.s + Math.min(offset, t.len) : 0;
    }
    const r = document.createRange();
    try {
      r.setStart(container, offset);
      r.collapse(true);
    } catch {
      return 0;
    }
    const inBlock = this.leafOf(container);
    for (const t of toks) {
      if (r.comparePoint(t.node, 0) < 0) continue;
      if (t.k === "b") return t.node === container || t.node.contains(container) || !inBlock ? t.s + 1 : t.s;
      return t.s;
    }
    const last = toks[toks.length - 1];
    return last ? last.s + last.len : 0;
  }
  pointAt(pos: number, toks = this.tokens()): [Node, number] {
    let cand: [Node, number] | null = null;
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (t.k === "t" && pos >= t.s && pos <= t.s + t.len) return [t.node, pos - t.s];
      if (t.s > pos) break;
      if (t.k === "a") {
        const p = t.node.parentNode!;
        const idx = Array.prototype.indexOf.call(p.childNodes, t.node);
        if (pos === t.s) return [p, idx];
        if (pos === t.s + 1) cand = [p, idx + 1];
      } else if (t.k === "b" && pos === t.s + 1) cand = [t.node, 0];
      else if (t.k === "b" && pos === t.s) cand = [t.node, 0];
    }
    if (cand) return cand;
    const last = [...toks].reverse().find((t) => t.k === "b");
    return last ? [last.node, last.node.childNodes.length] : [this.root, this.root.childNodes.length];
  }
  linearText(toks = this.tokens()) {
    return toks.map((t) => (t.k === "t" ? (t.node as Text).data : t.k === "b" ? "\n" : "\ufffc")).join("");
  }

  // ------------------------------------------------------------ selection
  range(): Range | null {
    const s = document.getSelection();
    if (s && s.rangeCount) {
      const r = s.getRangeAt(0);
      if (this.root.contains(r.commonAncestorContainer)) return r;
    }
    return this.savedRange && this.root.contains(this.savedRange.commonAncestorContainer) ? this.savedRange : null;
  }
  remember() {
    const s = document.getSelection();
    if (s && s.rangeCount) {
      const r = s.getRangeAt(0);
      if (this.root.contains(r.commonAncestorContainer)) this.savedRange = r.cloneRange();
    }
  }
  saveSel(): { a: number; f: number } {
    const r = this.range();
    if (!r) return { a: 0, f: 0 };
    const toks = this.tokens();
    const s = document.getSelection();
    if (s && s.rangeCount && s.anchorNode && this.root.contains(s.anchorNode) && s.focusNode) return { a: this.posOf(s.anchorNode, s.anchorOffset, toks), f: this.posOf(s.focusNode, s.focusOffset, toks) };
    return { a: this.posOf(r.startContainer, r.startOffset, toks), f: this.posOf(r.endContainer, r.endOffset, toks) };
  }
  setSel(a: number, f = a, focus = true) {
    const toks = this.tokens();
    const [an, ao] = this.pointAt(a, toks);
    const [fn, fo] = this.pointAt(f, toks);
    const s = document.getSelection();
    if (!s) return;
    if (focus) this.root.focus({ preventScroll: true });
    try {
      s.setBaseAndExtent(an, ao, fn, fo);
    } catch {
      /* ignore */
    }
    this.remember();
  }
  restore() {
    const r = this.savedRange;
    if (!r) return;
    this.root.focus({ preventScroll: true });
    const s = document.getSelection();
    if (s) {
      s.removeAllRanges();
      s.addRange(r);
    }
  }

  // ------------------------------------------------------------ history
  snap(): Snap {
    const { a, f } = this.saveSel();
    return { html: this.root.innerHTML, a, f };
  }
  checkpoint() {
    this.undoStack.push(this.snap());
    if (this.undoStack.length > 300) this.undoStack.shift();
    this.redoStack = [];
    this.lastKind = "";
  }
  /** Called on beforeinput: groups typing into one undo step per burst. */
  beforeTyping(kind: string) {
    const now = Date.now();
    const k = /delete/.test(kind) ? "del" : /insertParagraph|insertLineBreak/.test(kind) ? "para" : "ins";
    if (now - this.lastTyping > 1000 || k !== this.lastKind || k === "para") {
      this.undoStack.push(this.snap());
      if (this.undoStack.length > 300) this.undoStack.shift();
      this.redoStack = [];
    }
    this.lastKind = k;
    this.lastTyping = now;
  }
  private apply(s: Snap) {
    this.root.innerHTML = s.html;
    this.setSel(s.a, s.f);
    this.lastKind = "";
    this.onChange();
  }
  undo() {
    const s = this.undoStack.pop();
    if (!s) return false;
    this.redoStack.push(this.snap());
    this.apply(s);
    return true;
  }
  redo() {
    const s = this.redoStack.pop();
    if (!s) return false;
    this.undoStack.push(this.snap());
    this.apply(s);
    return true;
  }
  load(html: string) {
    this.root.innerHTML = html || "<p><br></p>";
    this.undoStack = [];
    this.redoStack = [];
    this.ensureStructure();
  }

  // ------------------------------------------------------------ structure
  /** Wrap stray inline content in paragraphs; Chrome sometimes leaves text or <div>s at the top level or in cells. */
  ensureStructure(): boolean {
    let changed = false;
    const fix = (container: Element) => {
      let run: Node[] = [];
      const flush = (before: Node | null) => {
        if (!run.length) return;
        if (run.every((n) => isText(n) && !/\S/.test(n.nodeValue ?? "") && !(n.nodeValue ?? "").includes("\u00a0"))) {
          run.forEach((n) => n.parentNode?.removeChild(n));
          run = [];
          return;
        }
        const p = document.createElement("p");
        container.insertBefore(p, before);
        run.forEach((n) => p.appendChild(n));
        run = [];
        changed = true;
      };
      for (const c of Array.from(container.childNodes)) {
        if (isEl(c)) {
          const t = tagOf(c);
          if (t === "div" && c.getAttribute("data-page-break") == null) {
            const p = document.createElement("p");
            for (const a of Array.from(c.attributes)) if (a.name === "style" || a.name === "dir") p.setAttribute(a.name, a.value);
            while (c.firstChild) p.appendChild(c.firstChild);
            c.replaceWith(p);
            changed = true;
            flush(p);
            continue;
          }
          if (LEAF_BLOCKS.has(t) || ["ul", "ol", "table", "hr"].includes(t) || c.getAttribute("data-page-break") != null) {
            flush(c);
            if (t === "table") c.querySelectorAll("td,th").forEach((cell) => fix(cell));
            continue;
          }
        }
        run.push(c);
      }
      flush(null);
      if (!container.firstChild) {
        container.innerHTML = "<p><br></p>";
        changed = true;
      }
    };
    fix(this.root);
    // A document must not end with a table or page break: the caret needs somewhere to go.
    const last = this.root.lastElementChild;
    if (last && (tagOf(last) === "table" || last.getAttribute("data-page-break") != null || tagOf(last) === "hr")) this.root.appendChild(Object.assign(document.createElement("p"), { innerHTML: "<br>" }));
    const first = this.root.firstElementChild;
    if (first && tagOf(first) === "table") this.root.insertBefore(Object.assign(document.createElement("p"), { innerHTML: "<br>" }), first);
    return changed;
  }

  leafOf(n: Node | null): HTMLElement | null {
    while (n && n !== this.root) {
      if (isLeaf(n)) return n as HTMLElement;
      n = n.parentNode;
    }
    return null;
  }
  /** Leaf blocks whose own content intersects the selection. */
  selectedBlocks(): HTMLElement[] {
    const r = this.range();
    if (!r) return [];
    const toks = this.tokens();
    const a = this.posOf(r.startContainer, r.startOffset, toks);
    const f = this.posOf(r.endContainer, r.endOffset, toks);
    const bl = toks.filter((t) => t.k === "b");
    const out: HTMLElement[] = [];
    for (let i = 0; i < bl.length; i++) {
      const s = bl[i].s + 1;
      const e = i + 1 < bl.length ? bl[i + 1].s : Infinity;
      if (s <= f && a <= e) out.push(bl[i].node as HTMLElement);
    }
    if (!out.length) {
      const b = this.leafOf(r.startContainer);
      if (b) out.push(b);
    }
    return out;
  }
  currentBlock() {
    const r = this.range();
    return r ? this.leafOf(r.startContainer) : null;
  }

  // ------------------------------------------------------------ marks
  marksOf(n: Node): Marks {
    const chain: Element[] = [];
    let e: Node | null = isText(n) ? n.parentNode : n;
    while (e && e !== this.root && !isLeaf(e)) {
      if (isEl(e)) chain.push(e);
      e = e.parentNode;
    }
    let m: Marks = {};
    for (let i = chain.length - 1; i >= 0; i--) m = deriveMarks(chain[i], m);
    return m;
  }
  /** Text nodes fully inside the (boundary-split) selection. */
  private selectedTexts(r: Range): Text[] {
    const out: Text[] = [];
    const anc = r.commonAncestorContainer;
    if (isText(anc)) return anc.length ? [anc] : [];
    const w = document.createTreeWalker(anc, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) if (r.intersectsNode(n) && (n as Text).length) out.push(n as Text);
    return out.filter((t) => {
      if (t === r.startContainer && r.startOffset >= t.length) return false;
      if (t === r.endContainer && r.endOffset === 0) return false;
      return true;
    });
  }
  /** Marks at the caret / common to the selection (for toolbar state). */
  activeMarks(): Marks & { mixedB?: boolean } {
    const r = this.range();
    if (!r) return {};
    if (r.collapsed) {
      let n: Node = r.startContainer;
      if (!isText(n)) {
        const k = n.childNodes[Math.max(0, r.startOffset - 1)] ?? n.childNodes[r.startOffset];
        if (k) n = k;
        while (n.lastChild && !isAtom(n)) n = n.lastChild;
      }
      return this.marksOf(n);
    }
    const texts = this.selectedTexts(r);
    if (!texts.length) return this.marksOf(r.startContainer);
    const ms = texts.map((t) => this.marksOf(t));
    const out: Marks = {};
    for (const k of ["b", "i", "u", "s", "sup", "sub", "code"] as const) if (ms.every((m) => m[k])) out[k] = true;
    for (const k of ["href", "color", "bg", "font"] as const) if (ms.every((m) => m[k] === ms[0][k])) out[k] = ms[0][k] as never;
    if (ms.every((m) => m.size === ms[0].size)) out.size = ms[0].size;
    return out;
  }

  normalizeBlock(block: Element) {
    const runs = readInline(block);
    const nested = Array.from(block.children).filter((c) => ["ul", "ol"].includes(tagOf(c)) || LEAF_BLOCKS.has(tagOf(c)));
    nested.forEach((n) => n.remove());
    block.innerHTML = toHtml(inlineNodes(runs, tagOf(block) === "pre"));
    nested.forEach((n) => block.appendChild(n));
  }

  /** Set (or clear with "") inline properties on the selection. Collapsed selection: formats the next typed text. */
  setMarks(patch: Partial<Record<XKey, string>>) {
    const r = this.range();
    if (!r) return;
    this.checkpoint();
    if (r.collapsed) {
      const span = document.createElement("span");
      for (const [k, v] of Object.entries(patch)) span.setAttribute("data-x-" + k, v ?? "");
      span.appendChild(document.createTextNode("\u200b"));
      r.insertNode(span);
      const s = document.getSelection()!;
      s.setBaseAndExtent(span.firstChild!, 1, span.firstChild!, 1);
      this.remember();
      this.onChange();
      return;
    }
    const sel = this.saveSel();
    // split boundary text nodes so the selection covers whole nodes
    if (isText(r.endContainer) && r.endOffset < r.endContainer.length && r.endOffset > 0) r.endContainer.splitText(r.endOffset);
    if (isText(r.startContainer) && r.startOffset > 0 && r.startOffset < r.startContainer.length) {
      const t = r.startContainer.splitText(r.startOffset);
      r.setStart(t, 0);
    }
    const texts = this.selectedTexts(r);
    const blocks = new Set<Element>();
    for (const t of texts) {
      const span = document.createElement("span");
      for (const [k, v] of Object.entries(patch)) span.setAttribute("data-x-" + k, v ?? "");
      t.parentNode!.insertBefore(span, t);
      span.appendChild(t);
      const b = this.leafOf(span);
      if (b) blocks.add(b);
    }
    if (patch.href != null) {
      // linked images
      const anc = r.commonAncestorContainer;
      if (isEl(anc) || anc.parentNode)
        (isEl(anc) ? anc : (anc.parentNode as Element)).querySelectorAll("img").forEach((img) => {
          if (!r.intersectsNode(img)) return;
          const a = img.closest("a");
          if (patch.href) {
            if (a) a.setAttribute("href", patch.href);
            else {
              const na = document.createElement("a");
              na.href = patch.href;
              img.replaceWith(na);
              na.appendChild(img);
            }
          } else if (a) a.replaceWith(...Array.from(a.childNodes));
        });
    }
    blocks.forEach((b) => this.normalizeBlock(b));
    this.setSel(sel.a, sel.f);
    this.onChange();
  }
  toggleMark(k: "b" | "i" | "u" | "s" | "sup" | "sub" | "code") {
    const on = !this.activeMarks()[k];
    const patch: Partial<Record<XKey, string>> = { [k]: on ? "1" : "0" };
    if (on && k === "sup") patch.sub = "0";
    if (on && k === "sub") patch.sup = "0";
    this.setMarks(patch);
  }
  clearFormatting() {
    this.setMarks({ clear: "1" });
    this.transform((p) => {
      p.style = p.style === "code" || p.style === "quote" || HEADINGS.has(p.style) || p.style === "title" ? "p" : p.style;
      delete p.align;
      delete p.lh;
      delete p.indent;
    }, false);
  }

  // ------------------------------------------------------------ block transforms
  /** Read the region holding the selected blocks into the model, change the selected paragraphs, render it back. */
  transform(fn: (p: Para, all: Block[]) => void, checkpoint = true, after?: (blocks: Block[]) => void) {
    const sel = this.selectedBlocks();
    if (!sel.length) return;
    if (checkpoint) this.checkpoint();
    const saved = this.saveSel();
    // container: root or the table cell holding the first block
    const cell = sel[0].closest("td,th");
    const container: Element = cell && this.root.contains(cell) && sel.every((b) => cell.contains(b)) ? cell : this.root;
    const top = (n: Element) => {
      let x: Node = n;
      while (x.parentNode && x.parentNode !== container) x = x.parentNode;
      return x as Element;
    };
    const kids = Array.from(container.children);
    let i0 = kids.indexOf(top(sel[0]));
    let i1 = kids.indexOf(top(sel[sel.length - 1]));
    if (i0 < 0 || i1 < 0) return;
    // include neighbouring lists so new items can join them
    if (i0 > 0 && ["ul", "ol"].includes(tagOf(kids[i0 - 1]))) i0--;
    if (i1 < kids.length - 1 && ["ul", "ol"].includes(tagOf(kids[i1 + 1]))) i1++;
    sel.forEach((b) => b.setAttribute("data-wsel", "1"));
    const frag = document.createElement("div");
    const region = kids.slice(i0, i1 + 1);
    const anchor = region[region.length - 1].nextSibling;
    region.forEach((k) => frag.appendChild(k));
    const blocks = readBlocks(frag, { collapse: false });
    const visit = (bs: Block[]) => {
      for (const b of bs) {
        if (b.k === "p" && b.sel) fn(b, blocks);
        if (b.k === "table") b.rows.forEach((r) => r.forEach((c) => visit(c.blocks)));
      }
    };
    visit(blocks);
    after?.(blocks);
    fixLevels(blocks);
    const strip = (bs: Block[]) => bs.forEach((b) => (b.k === "p" ? delete b.sel : b.k === "table" ? b.rows.forEach((r) => r.forEach((c) => strip(c.blocks))) : 0));
    strip(blocks);
    const tmp = document.createElement("div");
    tmp.innerHTML = blocksToHtml(blocks);
    const nodes = Array.from(tmp.childNodes);
    nodes.forEach((n) => container.insertBefore(n, anchor));
    this.root.querySelectorAll("[data-wsel]").forEach((e) => e.removeAttribute("data-wsel"));
    this.setSel(saved.a, saved.f);
    this.onChange();
  }
  setStyle(style: PStyle) {
    this.transform((p) => {
      p.style = style;
      if (style !== "p" && p.list) delete p.list;
    });
  }
  setAlign(a: Align | undefined) {
    this.transform((p) => {
      if (a && a !== "left") p.align = a;
      else delete p.align;
    });
  }
  setLineHeight(lh: number | undefined) {
    this.transform((p) => {
      if (lh && Math.abs(lh - 1.15) > 0.01) p.lh = lh;
      else delete p.lh;
    });
  }
  indent(dir: 1 | -1) {
    this.transform((p) => {
      if (p.list) {
        if (dir > 0) p.list.level = Math.min(8, p.list.level + 1);
        else if (p.list.level > 0) p.list.level--;
        else delete p.list;
      } else {
        const v = Math.max(0, (p.indent ?? 0) + dir * 48);
        if (v) p.indent = v;
        else delete p.indent;
      }
    });
  }
  toggleList(type: ListType) {
    const blocks = this.selectedBlocks();
    const all = blocks.length > 0 && blocks.every((b) => tagOf(b) === "li" && listTypeOf(b) === type);
    const id = newListId();
    this.transform(
      (p) => {
        if (all) {
          delete p.list;
          return;
        }
        p.list = { type, level: p.list?.level ?? 0, id, checked: type === "check" ? p.list?.checked ?? false : undefined };
        if (type !== "check") delete p.list.checked;
        delete p.indent;
        if (p.style !== "p") p.style = "p";
      },
      true,
      (bs) => {
        if (all) return;
        // join with a list of the same type right before/after
        const first = bs.findIndex((b) => b.k === "p" && b.list?.id === id);
        const prev = bs[first - 1];
        let joinId: number | null = null;
        if (prev && prev.k === "p" && prev.list && rootType(bs, first - 1) === type) joinId = prev.list.id;
        let last = first;
        while (last + 1 < bs.length && (bs[last + 1] as Para).list?.id === id) last++;
        const next = bs[last + 1];
        const nextId = next && next.k === "p" && next.list && next.list.level === 0 && next.list.type === type ? next.list.id : null;
        const target = joinId ?? nextId;
        if (target != null) for (const b of bs) if (b.k === "p" && b.list && (b.list.id === id || b.list.id === nextId)) b.list.id = target;
      },
    );
  }
  toggleCheck(li: HTMLElement) {
    this.checkpoint();
    li.setAttribute("data-checked", li.getAttribute("data-checked") === "true" ? "false" : "true");
    this.onChange();
  }

  // ------------------------------------------------------------ inserting
  /** Insert canonical HTML at the caret. Inline-only content goes into the current paragraph; blocks split it. */
  insertHtml(html: string, opts: { checkpoint?: boolean } = {}) {
    if (opts.checkpoint !== false) this.checkpoint();
    let r = this.range();
    if (!r) {
      this.setSel(this.linearText().length);
      r = this.range();
      if (!r) return;
    }
    const tmp = document.createElement("div");
    tmp.innerHTML = html;
    const kidsArr = Array.from(tmp.childNodes);
    const single = kidsArr.length === 1 && isEl(kidsArr[0]) && tagOf(kidsArr[0]) === "p" && !(kidsArr[0] as Element).getAttribute("data-style");
    r.deleteContents();
    const block = this.leafOf(r.startContainer);
    if (single || !kidsArr.some((n) => isEl(n) && !["span", "strong", "em", "u", "s", "a", "img", "br", "sup", "sub", "code"].includes(tagOf(n)))) {
      const src = single ? (kidsArr[0] as Element) : tmp;
      const frag = document.createDocumentFragment();
      const inl = Array.from(src.childNodes).filter((n, i, a) => !(isEl(n) && tagOf(n) === "br" && i === a.length - 1 && a.length > 1));
      if (inl.length === 1 && isEl(inl[0]) && tagOf(inl[0]) === "br" && single) return this.onChange();
      inl.forEach((n) => frag.appendChild(n));
      const lastNode = frag.lastChild;
      r.insertNode(frag);
      if (lastNode) {
        const s = document.getSelection()!;
        const rr = document.createRange();
        rr.setStartAfter(lastNode);
        rr.collapse(true);
        s.removeAllRanges();
        s.addRange(rr);
      }
      if (block) {
        const pos = this.saveSel();
        block.querySelectorAll(":scope > br:not(:last-child)").length;
        this.normalizeBlock(block);
        this.setSel(pos.a);
      }
      this.remember();
      this.onChange();
      return;
    }
    // block insert
    let target: Element | null = block;
    if (target && tagOf(target) === "li") {
      let top: Element = target;
      while (top.parentElement && top.parentElement !== this.root && !top.parentElement.matches("td,th")) top = top.parentElement;
      target = top;
      const after = Array.from(tmp.childNodes);
      after.forEach((n) => target!.parentNode!.insertBefore(n, target!.nextSibling));
      this.ensureStructure();
      const lastIns = after[after.length - 1];
      this.caretAfterNode(lastIns);
      this.onChange();
      return;
    }
    if (!target) {
      this.root.append(...Array.from(tmp.childNodes));
      this.ensureStructure();
      this.onChange();
      return;
    }
    // split the paragraph at the caret
    const tail = document.createRange();
    tail.setStart(r.startContainer, r.startOffset);
    tail.setEnd(target, target.childNodes.length);
    const rest = tail.extractContents();
    const second = target.cloneNode(false) as Element;
    second.appendChild(rest);
    const parent = target.parentNode!;
    const nodes = Array.from(tmp.childNodes);
    let ref: Node | null = target.nextSibling;
    const emptyFirst = !(target.textContent ?? "").replace(/\u200b/g, "") && !target.querySelector("img");
    for (const n of nodes) parent.insertBefore(n, ref);
    const secondEmpty = !(second.textContent ?? "").replace(/\u200b/g, "") && !second.querySelector("img");
    if (!secondEmpty || !ref || (isEl(ref) && !LEAF_BLOCKS.has(tagOf(ref as Element)))) {
      if (secondEmpty) second.innerHTML = "<br>";
      parent.insertBefore(second, ref);
      ref = second;
    }
    if (emptyFirst) target.remove();
    else if (!target.firstChild) target.innerHTML = "<br>";
    this.ensureStructure();
    const lastIns = nodes[nodes.length - 1];
    if (ref && isEl(ref) && LEAF_BLOCKS.has(tagOf(ref))) this.caretIn(ref as Element);
    else this.caretAfterNode(lastIns);
    this.onChange();
  }
  caretIn(el: Element, atEnd = false) {
    const toks = this.tokens();
    const t = toks.find((x) => x.node === el);
    if (!t) return;
    let pos = t.s + 1;
    if (atEnd) {
      const idx = toks.indexOf(t);
      const nextB = toks.slice(idx + 1).find((x) => x.k === "b" && !el.contains(x.node));
      pos = nextB ? nextB.s : toks[toks.length - 1].s + toks[toks.length - 1].len;
    }
    this.setSel(pos);
  }
  caretAfterNode(n: Node | undefined) {
    if (!n) return;
    let next: Node | null = n.nextSibling;
    while (next && !(isEl(next) && (LEAF_BLOCKS.has(tagOf(next)) || next.querySelector?.("p,li,h1,h2,h3")))) next = next.nextSibling;
    if (next && isEl(next)) {
      const leaf = LEAF_BLOCKS.has(tagOf(next)) ? next : next.querySelector("p,li,h1,h2,h3,h4,h5,h6,blockquote,pre");
      if (leaf) return this.caretIn(leaf);
    }
  }
  insertImage(src: string, w?: number, alt = "") {
    const img = document.createElement("img");
    img.src = src;
    if (w) img.setAttribute("width", String(Math.round(w)));
    img.alt = alt;
    this.insertHtml(img.outerHTML);
  }
  insertTable(rows: number, cols: number, header = false) {
    const cell = (h: boolean) => `<${h ? "th" : "td"}><p><br></p></${h ? "th" : "td"}>`;
    const trs = Array.from({ length: rows }, (_, r) => `<tr>${Array.from({ length: cols }, () => cell(header && r === 0)).join("")}</tr>`).join("");
    this.insertHtml(`<table><tbody>${trs}</tbody></table>`);
    // caret into the first cell
    const r = this.range();
    const tables = this.root.querySelectorAll("table");
    let t: HTMLTableElement | null = null;
    tables.forEach((x) => {
      if (r && x.compareDocumentPosition(r.startContainer) & Node.DOCUMENT_POSITION_FOLLOWING) t = x;
    });
    const first = (t as HTMLTableElement | null)?.querySelector("td p, th p");
    if (first) this.caretIn(first);
  }
  insertLink(href: string, text?: string) {
    const r = this.range();
    if (!r) return;
    if (r.collapsed) {
      const a = document.createElement("a");
      a.href = href;
      a.textContent = text || href;
      this.insertHtml(a.outerHTML);
    } else this.setMarks({ href });
  }
  /** Select the whole link around the caret (for editing/removing it). */
  selectLinkAt(): HTMLAnchorElement | null {
    const r = this.range();
    if (!r) return null;
    const a = (isText(r.startContainer) ? r.startContainer.parentElement : (r.startContainer as Element))?.closest("a");
    if (!a || !this.root.contains(a)) return null;
    const rr = document.createRange();
    rr.selectNodeContents(a);
    const s = document.getSelection()!;
    s.removeAllRanges();
    s.addRange(rr);
    this.remember();
    return a as HTMLAnchorElement;
  }

  // ------------------------------------------------------------ tables
  cellAt(): HTMLTableCellElement | null {
    const r = this.range();
    if (!r) return null;
    const n = isText(r.startContainer) ? r.startContainer.parentElement : (r.startContainer as Element);
    const c = n?.closest("td,th") as HTMLTableCellElement | null;
    return c && this.root.contains(c) ? c : null;
  }
  tableOp(op: "rowAbove" | "rowBelow" | "colLeft" | "colRight" | "delRow" | "delCol" | "delTable" | "merge" | "split" | "header", arg?: string): void {
    const cell = this.cellAt();
    if (!cell) return;
    const table = cell.closest("table")!;
    this.checkpoint();
    const g = gridOf(table);
    const pos = g.find(cell);
    if (!pos) return;
    const { r: R0, c: C0 } = pos;
    const newCell = (tag = "td") => {
      const c = document.createElement(tag);
      c.innerHTML = "<p><br></p>";
      return c;
    };
    const rows = g.rows;
    if (op === "rowAbove" || op === "rowBelow") {
      const at = op === "rowAbove" ? R0 : R0 + cell.rowSpan - 1;
      const tr = document.createElement("tr");
      const ref = op === "rowAbove" ? rows[at] : rows[at].nextSibling;
      for (let c = 0; c < g.cols; c++) {
        const s = g.grid[at][c];
        if (!s) {
          tr.appendChild(newCell());
          continue;
        }
        const startR = g.find(s)!.r;
        const spansAcross = op === "rowAbove" ? startR < at : startR + s.rowSpan - 1 > at;
        if (spansAcross) {
          if (g.find(s)!.c === c) s.rowSpan++;
          c += s.colSpan - 1;
        } else tr.appendChild(newCell(tagOf(s) === "th" && op === "rowBelow" && false ? "th" : "td"));
      }
      rows[at].parentNode!.insertBefore(tr, ref);
    } else if (op === "colLeft" || op === "colRight") {
      const at = op === "colLeft" ? C0 : C0 + cell.colSpan - 1;
      for (let r = 0; r < rows.length; r++) {
        const s = g.grid[r][at];
        if (!s) {
          rows[r].appendChild(newCell());
          continue;
        }
        const p = g.find(s)!;
        const spansAcross = op === "colLeft" ? p.c < at : p.c + s.colSpan - 1 > at;
        if (spansAcross) {
          if (p.r === r) s.colSpan++;
          continue;
        }
        if (p.r !== r) {
          // covered by a rowspan from above: insert relative to the next real cell in this row
          const nc = newCell();
          const after = Array.from(rows[r].children).find((x) => g.find(x as HTMLTableCellElement)!.c > at);
          rows[r].insertBefore(nc, op === "colLeft" ? after ?? null : after ?? null);
          continue;
        }
        const nc = newCell(tagOf(s));
        if (op === "colLeft") rows[r].insertBefore(nc, s);
        else rows[r].insertBefore(nc, s.nextSibling);
      }
    } else if (op === "delRow") {
      if (rows.length === 1) return this.tableOp("delTable");
      const r = R0;
      for (let c = 0; c < g.cols; c++) {
        const s = g.grid[r][c];
        if (!s) continue;
        const p = g.find(s)!;
        if (p.c !== c) continue;
        if (p.r < r) s.rowSpan--;
        else if (s.rowSpan > 1) {
          // move the spanning cell down one row
          s.rowSpan--;
          const nextRow = rows[r + 1];
          const after = Array.from(nextRow.children).find((x) => g.find(x as HTMLTableCellElement)!.c > c);
          nextRow.insertBefore(s, after ?? null);
        }
      }
      rows[r].remove();
    } else if (op === "delCol") {
      if (g.cols === 1) return this.tableOp("delTable");
      for (let r = 0; r < rows.length; r++) {
        const s = g.grid[r][C0];
        if (!s) continue;
        const p = g.find(s)!;
        if (p.r !== r) continue;
        if (s.colSpan > 1) s.colSpan--;
        else s.remove();
      }
    } else if (op === "delTable") {
      const p = document.createElement("p");
      p.innerHTML = "<br>";
      table.replaceWith(p);
      this.ensureStructure();
      this.caretIn(p);
      this.onChange();
      return;
    } else if (op === "merge") {
      const r = this.range()!;
      const cells = Array.from(table.querySelectorAll("td,th")).filter((c) => c.closest("table") === table && r.intersectsNode(c)) as HTMLTableCellElement[];
      if (cells.length < 2) return;
      let r0 = Infinity,
        c0 = Infinity,
        r1 = -1,
        c1 = -1;
      for (const c of cells) {
        const p = g.find(c)!;
        r0 = Math.min(r0, p.r);
        c0 = Math.min(c0, p.c);
        r1 = Math.max(r1, p.r + c.rowSpan - 1);
        c1 = Math.max(c1, p.c + c.colSpan - 1);
      }
      const keep = g.grid[r0][c0]!;
      const seen = new Set<Element>([keep]);
      for (let rr = r0; rr <= r1; rr++)
        for (let cc = c0; cc <= c1; cc++) {
          const s = g.grid[rr]?.[cc];
          if (!s || seen.has(s)) continue;
          seen.add(s);
          const hasText = (s.textContent ?? "").replace(/\u200b/g, "").trim() || s.querySelector("img,table");
          if (hasText) while (s.firstChild) keep.appendChild(s.firstChild);
          s.remove();
        }
      keep.colSpan = c1 - c0 + 1;
      keep.rowSpan = r1 - r0 + 1;
      rows.forEach((tr) => {
        if (!tr.children.length) tr.remove();
      });
    } else if (op === "split") {
      const rs = cell.rowSpan,
        cs = cell.colSpan;
      if (rs === 1 && cs === 1) return;
      cell.rowSpan = 1;
      cell.colSpan = 1;
      for (let dc = 1; dc < cs; dc++) cell.after(newCell(tagOf(cell)));
      for (let dr = 1; dr < rs; dr++) {
        const tr = rows[R0 + dr];
        if (!tr) break;
        const after = Array.from(tr.children).find((x) => (g.find(x as HTMLTableCellElement)?.c ?? 0) > C0);
        for (let dc = 0; dc < cs; dc++) tr.insertBefore(newCell(), after ?? null);
      }
    } else if (op === "header") {
      const first = rows[0];
      const isHeader = Array.from(first.children).every((c) => tagOf(c) === "th");
      for (const c of Array.from(first.children)) {
        const n = document.createElement(isHeader ? "td" : "th");
        for (const a of Array.from(c.attributes)) n.setAttribute(a.name, a.value);
        while (c.firstChild) n.appendChild(c.firstChild);
        c.replaceWith(n);
      }
    }
    if (arg) void arg;
    for (const c of Array.from(table.querySelectorAll("td,th")) as HTMLTableCellElement[]) {
      if (c.colSpan <= 1) c.removeAttribute("colspan");
      if (c.rowSpan <= 1) c.removeAttribute("rowspan");
    }
    this.ensureStructure();
    if (cell.isConnected) {
      const p = cell.querySelector("p,li,h1,h2,h3,blockquote,pre");
      if (p) this.caretIn(p);
    }
    this.onChange();
  }
  cellBackground(color: string) {
    const cell = this.cellAt();
    if (!cell) return;
    this.checkpoint();
    const r = this.range()!;
    const table = cell.closest("table")!;
    const cells = r.collapsed ? [cell] : (Array.from(table.querySelectorAll("td,th")).filter((c) => r.intersectsNode(c)) as HTMLElement[]);
    cells.forEach((c) => (c as HTMLElement).style.setProperty("background-color", color || ""));
    cells.forEach((c) => !color && (c as HTMLElement).style.removeProperty("background-color"));
    this.onChange();
  }
  /** Tab / Shift+Tab inside a table: move between cells, add a row at the end. */
  tabInTable(back: boolean): boolean {
    const cell = this.cellAt();
    if (!cell) return false;
    const table = cell.closest("table")!;
    const cells = (Array.from(table.querySelectorAll("td,th")) as HTMLElement[]).filter((c) => c.closest("table") === table);
    const i = cells.indexOf(cell);
    const next = cells[i + (back ? -1 : 1)];
    if (next) {
      const leaf = next.querySelector("p,li,h1,h2,h3,h4,blockquote,pre");
      if (leaf) {
        const toks = this.tokens();
        const t = toks.find((x) => x.node === leaf);
        const idx = t ? toks.indexOf(t) : -1;
        const nextB = toks.slice(idx + 1).find((x) => x.k === "b" && !next.contains(x.node));
        if (t) this.setSel(t.s + 1, nextB ? nextB.s : t.s + 1);
      }
      return true;
    }
    if (!back) {
      this.tableOp("rowBelow");
      const rows = table.querySelectorAll("tr");
      const leaf = rows[rows.length - 1]?.querySelector("p");
      if (leaf) this.caretIn(leaf);
    }
    return true;
  }

  // ------------------------------------------------------------ find & replace
  find(query: string, o: { caseSensitive?: boolean; wholeWord?: boolean; regex?: boolean }): { s: number; e: number; m: RegExpExecArray }[] {
    if (!query) return [];
    let re: RegExp;
    try {
      const src = o.regex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      re = new RegExp(o.wholeWord ? `(?<![\\p{L}\\p{N}_])(?:${src})(?![\\p{L}\\p{N}_])` : src, "gu" + (o.caseSensitive ? "" : "i"));
    } catch {
      return [];
    }
    const text = this.linearText();
    const out: { s: number; e: number; m: RegExpExecArray }[] = [];
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) && out.length < 5000) {
      if (m[0].length === 0) {
        re.lastIndex++;
        continue;
      }
      if (!/[\n\ufffc]/.test(m[0])) out.push({ s: m.index, e: m.index + m[0].length, m });
    }
    return out;
  }
  rangeOf(s: number, e: number, toks = this.tokens()): Range {
    const r = document.createRange();
    const [a, ao] = this.pointAt(s, toks);
    const [b, bo] = this.pointAt(e, toks);
    r.setStart(a, ao);
    r.setEnd(b, bo);
    return r;
  }
  replaceMatch(match: { s: number; e: number; m: RegExpExecArray }, repl: string, regex: boolean, checkpoint = true) {
    if (checkpoint) this.checkpoint();
    const text = regex ? expandReplacement(repl, match.m) : repl;
    const r = this.rangeOf(match.s, match.e);
    const sc = r.startContainer,
      so = r.startOffset;
    r.deleteContents();
    if (isText(sc)) sc.insertData(so, text);
    else r.insertNode(document.createTextNode(text));
    if (checkpoint) this.onChange();
    return text.length;
  }
  replaceAll(matches: { s: number; e: number; m: RegExpExecArray }[], repl: string, regex: boolean) {
    if (!matches.length) return 0;
    this.checkpoint();
    for (let i = matches.length - 1; i >= 0; i--) this.replaceMatch(matches[i], repl, regex, false);
    this.onChange();
    return matches.length;
  }

  // ------------------------------------------------------------ output
  blocks(): Block[] {
    return readBlocks(this.root, { collapse: false });
  }
  html(): string {
    return blocksToHtml(this.blocks());
  }
}

function listTypeOf(li: Element): ListType {
  const l = li.parentElement;
  if (!l) return "ul";
  if (l.getAttribute("data-type") === "check") return "check";
  return tagOf(l) === "ol" ? "ol" : "ul";
}
function rootType(bs: Block[], i: number): ListType | null {
  const b = bs[i];
  if (b.k !== "p" || !b.list) return null;
  for (let j = i; j >= 0; j--) {
    const q = bs[j];
    if (q.k !== "p" || !q.list || q.list.id !== b.list.id) break;
    if (q.list.level === 0) return q.list.type;
  }
  return b.list.type;
}
/** Keep list levels contiguous (no jumps of more than one level) so rendering never adds empty items. */
export function fixLevels(bs: Block[]) {
  let prev: Para | null = null;
  for (const b of bs) {
    if (b.k === "table") b.rows.forEach((r) => r.forEach((c) => fixLevels(c.blocks)));
    if (b.k !== "p" || !b.list) {
      prev = null;
      continue;
    }
    if (!prev || !prev.list || prev.list.id !== b.list.id) b.list.level = 0;
    else if (b.list.level > prev.list.level + 1) b.list.level = prev.list.level + 1;
    prev = b;
  }
}
export function expandReplacement(repl: string, m: RegExpExecArray) {
  return repl.replace(/\$(\$|&|\d{1,2}|<[^>]+>)/g, (all, k: string) => {
    if (k === "$") return "$";
    if (k === "&") return m[0];
    if (k.startsWith("<")) return m.groups?.[k.slice(1, -1)] ?? "";
    const n = parseInt(k);
    return n < m.length ? m[n] ?? "" : all;
  });
}

type Grid = { grid: (HTMLTableCellElement | null)[][]; rows: HTMLTableRowElement[]; cols: number; find: (c: Element) => { r: number; c: number } | null };
export function gridOf(table: HTMLTableElement): Grid {
  const rows = Array.from(table.rows).filter((r) => r.closest("table") === table);
  const grid: (HTMLTableCellElement | null)[][] = rows.map(() => []);
  const pos = new Map<Element, { r: number; c: number }>();
  rows.forEach((tr, r) => {
    let c = 0;
    for (const cell of Array.from(tr.cells)) {
      while (grid[r][c]) c++;
      pos.set(cell, { r, c });
      for (let dr = 0; dr < cell.rowSpan && r + dr < rows.length; dr++) for (let dc = 0; dc < cell.colSpan; dc++) grid[r + dr][c + dc] = cell;
      c += cell.colSpan;
    }
  });
  const cols = Math.max(1, ...grid.map((r) => r.length));
  for (const r of grid) for (let c = 0; c < cols; c++) if (r[c] === undefined) r[c] = null;
  return { grid, rows, cols, find: (c) => pos.get(c) ?? null };
}

export { renderBlocks };

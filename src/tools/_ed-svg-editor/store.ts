// The SVG editor's state: the live document (a real <svg> element), selection, tool, view, history, options, and
// every object operation (move, group, align, arrange, booleans, clipboard...). React components subscribe to it.
import { about, ap, inv, mul, num, parsePath, rotate as rotM, scale as scaleM, serializePath, smoothNode as smoothNodeAt, toNodes, fromNodes, transformPath, translate, unionBox, type Box, type Cmd, type Mat, type Pt, type Sub } from "./geom";
import { LOCK, SVG_NS, XLINK_NS, applyMatrix, byId, convertToPath, docBox, docMatrix, ensureDefs, getProp, isContainer, isGraphic, parentMatrix, parseSvg, reparent, shapeCmds, snapshot, uniqueId, viewBox } from "./svgdoc";

export type ToolId = "select" | "direct" | "pen" | "pencil" | "rect" | "ellipse" | "line" | "polygon" | "text" | "eyedropper" | "hand" | "zoom";
type Hist = { svg: string; sel: number[][]; scope: number[] | null };

const MAX_HIST = 100;
const MAX_HIST_CHARS = 40_000_000;

export class Editor {
  root: SVGSVGElement | null = null;
  name = "drawing.svg";
  sel: Element[] = [];
  /** The group the user entered by double-clicking (null = top level). */
  scope: Element | null = null;
  tool: ToolId = "select";
  view = { zoom: 1, x: 0, y: 0 };
  /** Canvas viewport size in CSS px (set by the canvas). */
  vp = { w: 800, h: 600 };
  needsFit = false;
  hist: Hist[] = [];
  hi = -1;
  dirty = false;
  /** Selected nodes for the node tool: subpath index and node index. */
  nodeSel: { s: number; k: number }[] = [];
  opts = { grid: false, gridSize: 10, snapGrid: false, snapObjects: true, rulers: true };
  defaults = { fill: "#5b8def", stroke: "#1f2937", strokeWidth: 2, fontFamily: "Inter, Arial, Helvetica, sans-serif", fontSize: 48, fontWeight: "400", sides: 5, star: true, inner: 0.5, smoothing: 50, radius: 0 };
  /** Keep the width / height ratio when typing sizes. */
  lockRatio = false;
  /** Status-bar message ("Copied", "Clipped with ..."). */
  note = "";
  version = 0;
  /** Called after every committed change (the host uses it to schedule the recovery copy). */
  onCommit: (() => void) | null = null;
  private ls = new Set<() => void>();
  private clip = "";
  private pasteCount = 0;

  subscribe = (fn: () => void) => {
    this.ls.add(fn);
    return () => void this.ls.delete(fn);
  };
  emit() {
    this.version++;
    for (const fn of this.ls) fn();
  }
  flash(msg: string) {
    this.note = msg;
    this.emit();
    const v = msg;
    setTimeout(() => {
      if (this.note === v) {
        this.note = "";
        this.emit();
      }
    }, 2600);
  }

  get scopeEl(): Element {
    return this.scope && this.root?.contains(this.scope) ? this.scope : this.root!;
  }
  get page(): Box {
    return this.root ? viewBox(this.root) : { x: 0, y: 0, w: 1, h: 1 };
  }

  // ----- document lifecycle -----
  load(root: SVGSVGElement, name: string) {
    this.root = root;
    this.name = name;
    this.sel = [];
    this.scope = null;
    this.nodeSel = [];
    this.hist = [{ svg: snapshot(root), sel: [], scope: null }];
    this.hi = 0;
    this.dirty = false;
    this.needsFit = true;
    this.tool = "select";
    this.emit();
  }
  /** Replace the whole document (code view edits) as one undoable step, keeping the view. */
  replaceRoot(root: SVGSVGElement) {
    this.root = root;
    this.sel = [];
    this.scope = null;
    this.nodeSel = [];
    this.commit();
  }
  close() {
    this.root = null;
    this.sel = [];
    this.scope = null;
    this.hist = [];
    this.hi = -1;
    this.dirty = false;
    this.emit();
  }

  // ----- history -----
  private pathOf(el: Element): number[] {
    const p: number[] = [];
    for (let e: Element = el; e !== this.root && e.parentElement; e = e.parentElement) p.unshift(Array.prototype.indexOf.call(e.parentElement.children, e));
    return p;
  }
  private elAt(p: number[]): Element | null {
    let e: Element | null = this.root;
    for (const k of p) e = e?.children[k] ?? null;
    return e;
  }
  commit() {
    if (!this.root) return;
    const h: Hist = { svg: snapshot(this.root), sel: this.sel.map((e) => this.pathOf(e)), scope: this.scope ? this.pathOf(this.scope) : null };
    if (this.hist[this.hi]?.svg === h.svg) {
      this.hist[this.hi] = h;
      this.emit();
      return;
    }
    this.hist = this.hist.slice(0, this.hi + 1);
    this.hist.push(h);
    let total = this.hist.reduce((n, x) => n + x.svg.length, 0);
    while (this.hist.length > 2 && (this.hist.length > MAX_HIST || total > MAX_HIST_CHARS)) total -= this.hist.shift()!.svg.length;
    this.hi = this.hist.length - 1;
    this.dirty = true;
    this.emit();
    this.onCommit?.();
  }
  private soon: ReturnType<typeof setTimeout> | null = null;
  /** Show a change now and record it in history once edits settle (sliders, colour pickers, typing). */
  commitSoon(ms = 350) {
    this.dirty = true;
    this.emit();
    if (this.soon) clearTimeout(this.soon);
    this.soon = setTimeout(() => {
      this.soon = null;
      this.commit();
    }, ms);
  }
  /** Flush a pending commitSoon (before undo, export...). */
  flush() {
    if (this.soon) {
      clearTimeout(this.soon);
      this.soon = null;
      this.commit();
    }
  }
  get canUndo() {
    return this.hi > 0;
  }
  get canRedo() {
    return this.hi < this.hist.length - 1;
  }
  private restore(h: Hist) {
    const doc = new DOMParser().parseFromString(h.svg, "image/svg+xml");
    const root = document.importNode(doc.documentElement, true) as unknown as SVGSVGElement;
    this.root = root;
    this.sel = h.sel.map((p) => this.elAt(p)).filter((e): e is Element => !!e);
    this.scope = h.scope ? this.elAt(h.scope) : null;
    this.nodeSel = [];
    this.dirty = true;
    this.emit();
    this.onCommit?.();
  }
  undo() {
    this.flush();
    if (this.hi > 0) this.restore(this.hist[--this.hi]);
  }
  redo() {
    if (this.hi < this.hist.length - 1) this.restore(this.hist[++this.hi]);
  }

  // ----- selection -----
  select(els: Element[]) {
    this.sel = Array.from(new Set(els));
    this.nodeSel = [];
    this.emit();
  }
  isLocked(el: Element) {
    for (let e: Element | null = el; e && e !== this.root; e = e.parentElement) if (e.hasAttribute(LOCK)) return true;
    return false;
  }
  isHidden(el: Element) {
    return el.getAttribute("display") === "none" || getProp(el, "display") === "none";
  }
  /** Graphic children shown in the layers panel and selectable at a level. */
  kids(parent: Element) {
    return Array.from(parent.children).filter((c) => isGraphic(c));
  }
  selectAll() {
    if (!this.root) return;
    this.select(this.kids(this.scopeEl).filter((e) => !this.isLocked(e) && !this.isHidden(e)));
  }
  enterScope(g: Element | null) {
    this.scope = g && g !== this.root ? g : null;
    this.emit();
  }
  /** The element a click on `target` should select, given the current scope (deep = the leaf itself). */
  pick(target: Element, deep: boolean, mutate = true): Element | null {
    if (!this.root || !this.root.contains(target) || target === this.root) return null;
    let t: Element = target;
    while (t.localName === "tspan" || t.localName === "textPath") t = t.parentElement!;
    if (deep) return this.isLocked(t) ? null : t;
    let scope = this.scopeEl;
    if (!scope.contains(t)) {
      if (mutate) this.scope = null;
      scope = this.root;
    }
    let e: Element | null = t;
    while (e && e.parentElement !== scope) e = e.parentElement;
    if (!e || !isGraphic(e) || this.isLocked(e)) return null;
    return e;
  }

  // ----- geometry -----
  box(els: Element[] = this.sel): Box | null {
    if (!this.root) return null;
    return unionBox(els.map((e) => docBox(e, this.root!)));
  }
  /** Apply a matrix given in root user space to elements. */
  transform(els: Element[], D: Mat) {
    const root = this.root!;
    for (const el of els) {
      const P = parentMatrix(el, root);
      applyMatrix(el, mul(inv(P), mul(D, P)));
    }
  }
  nudge(dx: number, dy: number) {
    if (!this.sel.length) return;
    this.transform(this.sel, translate(dx, dy));
    this.commit();
  }

  // ----- creating -----
  make(tag: string, attrs: Record<string, string | number>, parent: Element = this.scopeEl): SVGElement {
    const el = document.createElementNS(SVG_NS, tag) as SVGElement;
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, typeof v === "number" ? num(v, 3) : v);
    // New shapes go into the entered group, in that group's coordinates.
    parent.appendChild(el);
    return el;
  }
  /** Matrix from root user space into the current scope's coordinates. */
  get toScope(): Mat {
    const s = this.scopeEl;
    return s === this.root ? [1, 0, 0, 1, 0, 0] : inv(docMatrix(s, this.root!));
  }

  // ----- object operations -----
  deleteSel() {
    if (!this.sel.length) return;
    for (const e of this.sel) e.remove();
    this.sel = [];
    this.commit();
  }
  /** Give cloned ids fresh values and point internal references at them. */
  private freshIds(clone: Element) {
    const root = this.root!;
    const all = [clone, ...Array.from(clone.querySelectorAll("[id]"))].filter((e) => e.id);
    for (const e of all) {
      const old = e.id;
      const id = uniqueId(root, old);
      e.id = id;
      for (const x of [clone, ...Array.from(clone.querySelectorAll("*"))])
        for (const a of Array.from(x.attributes)) {
          if ((a.name === "href" || a.name === "xlink:href") && a.value === "#" + old) a.value = "#" + id;
          else if (a.value.includes(`#${old})`) || a.value.includes(`#${old}'`) || a.value.includes(`#${old}"`)) a.value = a.value.split(`#${old}`).join(`#${id}`);
        }
    }
  }
  duplicate(offset = 10) {
    if (!this.sel.length) return;
    const out: Element[] = [];
    for (const e of this.sel) {
      const c = e.cloneNode(true) as Element;
      e.after(c);
      this.freshIds(c);
      out.push(c);
    }
    if (offset) this.transform(out, translate(offset, offset));
    this.sel = out;
    this.commit();
  }
  /** Sort elements by document order. */
  order(els: Element[]) {
    return [...els].sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  }
  group() {
    if (!this.sel.length || !this.root) return;
    const els = this.order(this.sel);
    const last = els[els.length - 1];
    const parent = last.parentElement!;
    const g = document.createElementNS(SVG_NS, "g");
    g.setAttribute("id", uniqueId(this.root, "group"));
    parent.insertBefore(g, last.nextSibling);
    for (const e of els) reparent(e, g, null, this.root);
    this.sel = [g];
    this.commit();
  }
  ungroup() {
    if (!this.root) return;
    const out: Element[] = [];
    let did = false;
    for (const g of this.sel) {
      if (!isContainer(g) || g.localName === "switch") {
        out.push(g);
        continue;
      }
      did = true;
      const parent = g.parentElement!;
      const gm = docMatrix(g, this.root);
      const pm = parentMatrix(g, this.root);
      const inherit = ["fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-dasharray", "font-family", "font-size", "font-weight", "font-style", "text-anchor", "fill-rule", "fill-opacity", "stroke-opacity", "color"];
      const gop = parseFloat(getProp(g, "opacity") ?? "1");
      for (const c of Array.from(g.children)) {
        if (!isGraphic(c) && c.localName !== "defs") continue;
        for (const name of inherit) {
          const v = getProp(g, name);
          if (v !== null && getProp(c, name) === null && c.localName !== "defs") c.setAttribute(name, v);
        }
        if (gop < 1 && isGraphic(c)) c.setAttribute("opacity", num(gop * parseFloat(getProp(c, "opacity") ?? "1"), 3));
        for (const a of ["clip-path", "mask", "filter"]) {
          const v = getProp(g, a);
          if (v && !c.getAttribute(a) && isGraphic(c)) c.setAttribute(a, v);
        }
        parent.insertBefore(c, g);
        applyMatrix(c, mul(inv(pm), gm));
        if (isGraphic(c)) out.push(c);
      }
      if (this.scope === g) this.scope = null;
      g.remove();
    }
    if (!did) return;
    this.sel = out;
    this.commit();
  }
  arrange(dir: "front" | "forward" | "backward" | "back") {
    if (!this.sel.length) return;
    const els = this.order(this.sel);
    const sibs = (e: Element) => Array.from(e.parentElement!.children).filter(isGraphic);
    if (dir === "front") for (const e of els) e.parentElement!.appendChild(e);
    else if (dir === "back")
      for (const e of els) {
        const first = sibs(e).find((c) => !this.sel.includes(c)) ?? null;
        e.parentElement!.insertBefore(e, first);
      }
    else if (dir === "forward")
      for (const e of [...els].reverse()) {
        const s = sibs(e);
        const nx = s[s.indexOf(e) + 1];
        if (nx && !this.sel.includes(nx)) nx.after(e);
      }
    else
      for (const e of els) {
        const s = sibs(e);
        const pv = s[s.indexOf(e) - 1];
        if (pv && !this.sel.includes(pv)) pv.before(e);
      }
    this.commit();
  }
  align(kind: "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom") {
    if (!this.sel.length || !this.root) return;
    const ref = this.sel.length === 1 ? this.page : this.box()!;
    for (const e of this.sel) {
      const b = docBox(e, this.root);
      if (!b) continue;
      let dx = 0,
        dy = 0;
      if (kind === "left") dx = ref.x - b.x;
      if (kind === "hcenter") dx = ref.x + ref.w / 2 - (b.x + b.w / 2);
      if (kind === "right") dx = ref.x + ref.w - (b.x + b.w);
      if (kind === "top") dy = ref.y - b.y;
      if (kind === "vcenter") dy = ref.y + ref.h / 2 - (b.y + b.h / 2);
      if (kind === "bottom") dy = ref.y + ref.h - (b.y + b.h);
      if (dx || dy) this.transform([e], translate(dx, dy));
    }
    this.commit();
  }
  distribute(axis: "h" | "v") {
    if (this.sel.length < 3 || !this.root) return;
    const items = this.sel.map((e) => ({ e, b: docBox(e, this.root!)! })).filter((x) => x.b);
    const H = axis === "h";
    items.sort((a, b) => (H ? a.b.x - b.b.x : a.b.y - b.b.y));
    const start = H ? items[0].b.x : items[0].b.y;
    const lastB = items[items.length - 1].b;
    const end = H ? lastB.x + lastB.w : lastB.y + lastB.h;
    const total = items.reduce((n, x) => n + (H ? x.b.w : x.b.h), 0);
    const gap = (end - start - total) / (items.length - 1);
    let pos = start;
    for (const { e, b } of items) {
      const d = pos - (H ? b.x : b.y);
      if (Math.abs(d) > 1e-9) this.transform([e], H ? translate(d, 0) : translate(0, d));
      pos += (H ? b.w : b.h) + gap;
    }
    this.commit();
  }
  flip(axis: "h" | "v") {
    const b = this.box();
    if (!b) return;
    this.transform(this.sel, about(axis === "h" ? scaleM(-1, 1) : scaleM(1, -1), { x: b.x + b.w / 2, y: b.y + b.h / 2 }));
    this.commit();
  }
  rotateBy(deg: number) {
    const b = this.box();
    if (!b) return;
    this.transform(this.sel, about(rotM(deg), { x: b.x + b.w / 2, y: b.y + b.h / 2 }));
    this.commit();
  }
  toggleHidden(el: Element) {
    if (this.isHidden(el)) {
      el.removeAttribute("display");
      (el as SVGElement).style?.removeProperty("display");
      if (!el.getAttribute("style")?.trim()) el.removeAttribute("style");
    } else {
      el.setAttribute("display", "none");
      this.sel = this.sel.filter((s) => s !== el);
    }
    this.commit();
  }
  toggleLock(el: Element) {
    if (el.hasAttribute(LOCK)) el.removeAttribute(LOCK);
    else {
      el.setAttribute(LOCK, "1");
      this.sel = this.sel.filter((s) => s !== el && !el.contains(s));
    }
    this.commit();
  }
  convertToPaths() {
    const out: Element[] = [];
    let did = false;
    for (const e of this.sel) {
      if (e.localName === "path" || !shapeCmds(e)) {
        out.push(e);
        continue;
      }
      const p = convertToPath(e);
      if (p) {
        out.push(p);
        did = true;
      }
    }
    this.sel = out;
    if (did) this.commit();
    return did;
  }

  /** Path data of a shape in another coordinate space (`to` maps root space to it). */
  private pathIn(el: Element, to: Mat): Cmd[] | null {
    const cmds = shapeCmds(el);
    if (!cmds) return null;
    return transformPath(cmds, mul(to, docMatrix(el, this.root!)));
  }

  /** Union / exclude: merge shapes into one path. Intersect / subtract: clip-path or mask by the top shape. */
  boolean(mode: "union" | "exclude" | "intersect" | "subtract"): string | null {
    const root = this.root;
    if (!root || this.sel.length < 2) return "need2";
    const els = this.order(this.sel);
    if (mode === "union" || mode === "exclude") {
      const usable = els.filter((e) => shapeCmds(e));
      if (usable.length < 2) return "needShapes";
      const base = usable[0];
      const P = parentMatrix(base, root);
      const toBase = inv(P);
      const parts: Cmd[] = [];
      for (const e of usable) {
        let cmds = this.pathIn(e, toBase)!;
        if (mode === "union") cmds = windPositive(cmds);
        parts.push(...cmds);
      }
      const p = document.createElementNS(SVG_NS, "path");
      for (const a of Array.from(base.attributes)) if (!["x", "y", "width", "height", "rx", "ry", "cx", "cy", "r", "x1", "y1", "x2", "y2", "points", "d", "transform", "id"].includes(a.name)) p.setAttribute(a.name, a.value);
      p.setAttribute("id", uniqueId(root, mode));
      p.setAttribute("d", serializePath(parts, { precision: 3 }));
      p.setAttribute("fill-rule", mode === "union" ? "nonzero" : "evenodd");
      (p as SVGElement).style?.removeProperty("fill-rule");
      base.before(p);
      for (const e of usable) e.remove();
      this.sel = [p, ...els.filter((e) => !usable.includes(e))];
      this.commit();
      return null;
    }
    const top = els[els.length - 1];
    const rest = els.slice(0, -1);
    this.sel = rest;
    this.group();
    const g = this.sel[0];
    const defs = ensureDefs(root);
    const Pg = parentMatrix(g, root);
    const clone = top.cloneNode(true) as Element;
    clone.removeAttribute("transform");
    clone.removeAttribute("id");
    clone.removeAttribute(LOCK);
    applyMatrix(clone, mul(inv(Pg), docMatrix(top, root)));
    if (mode === "intersect") {
      const cp = document.createElementNS(SVG_NS, "clipPath");
      cp.setAttribute("id", uniqueId(root, "clip"));
      cp.appendChild(clone);
      defs.appendChild(cp);
      g.setAttribute("clip-path", `url(#${cp.id})`);
    } else {
      const mk = document.createElementNS(SVG_NS, "mask");
      mk.setAttribute("id", uniqueId(root, "mask"));
      mk.setAttribute("maskUnits", "userSpaceOnUse");
      const big = unionBox([this.page, docBox(g, root), docBox(top, root)])!;
      const inner = inv(Pg);
      const corners = [ap(inner, { x: big.x - big.w, y: big.y - big.h }), ap(inner, { x: big.x + 2 * big.w, y: big.y + 2 * big.h })];
      const bx = Math.min(corners[0].x, corners[1].x),
        by = Math.min(corners[0].y, corners[1].y),
        bw = Math.abs(corners[1].x - corners[0].x),
        bh = Math.abs(corners[1].y - corners[0].y);
      for (const [k, v] of Object.entries({ x: bx, y: by, width: bw, height: bh })) mk.setAttribute(k, num(v, 2));
      const bg = document.createElementNS(SVG_NS, "rect");
      for (const [k, v] of Object.entries({ x: bx, y: by, width: bw, height: bh })) bg.setAttribute(k, num(v, 2));
      bg.setAttribute("fill", "#fff");
      mk.appendChild(bg);
      const paintBlack = (n: Element) => {
        for (const e of [n, ...Array.from(n.querySelectorAll("*"))]) {
          if (!isGraphic(e)) continue;
          (e as SVGElement).style?.removeProperty("fill");
          (e as SVGElement).style?.removeProperty("stroke");
          if (getProp(e, "fill") !== "none" || e === n) e.setAttribute("fill", "#000");
          if (getProp(e, "stroke") && getProp(e, "stroke") !== "none") e.setAttribute("stroke", "#000");
          e.removeAttribute("opacity");
        }
      };
      paintBlack(clone);
      mk.appendChild(clone);
      defs.appendChild(mk);
      g.setAttribute("mask", `url(#${mk.id})`);
    }
    top.remove();
    this.sel = [g];
    this.commit();
    return null;
  }

  // ----- clipboard -----
  /** Markup of the selection as a standalone SVG (with the defs it references). */
  selectionMarkup(): string {
    const root = this.root;
    if (!root || !this.sel.length) return "";
    const els = this.order(this.sel);
    const b = this.box(els) ?? this.page;
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("xmlns", SVG_NS);
    svg.setAttribute("viewBox", `${num(b.x, 3)} ${num(b.y, 3)} ${num(Math.max(b.w, 1), 3)} ${num(Math.max(b.h, 1), 3)}`);
    svg.setAttribute("width", num(Math.max(b.w, 1), 3));
    svg.setAttribute("height", num(Math.max(b.h, 1), 3));
    const defs = document.createElementNS(SVG_NS, "defs");
    const seen = new Set<string>();
    const collect = (n: Element) => {
      for (const e of [n, ...Array.from(n.querySelectorAll("*"))])
        for (const a of Array.from(e.attributes)) {
          const ids = [...a.value.matchAll(/url\(\s*['"]?#([^'")\s]+)/g)].map((m) => m[1]);
          if ((a.name === "href" || a.name === "xlink:href") && a.value.startsWith("#")) ids.push(a.value.slice(1));
          for (const id of ids) {
            if (seen.has(id)) continue;
            seen.add(id);
            const ref = byId(root, id);
            if (ref && !els.some((s) => s.contains(ref))) {
              const c = ref.cloneNode(true) as Element;
              defs.appendChild(c);
              collect(ref);
            }
          }
        }
    };
    for (const e of els) collect(e);
    if (defs.children.length) svg.appendChild(defs);
    // Styles from <style> blocks travel too.
    for (const st of Array.from(root.querySelectorAll("style"))) svg.appendChild(st.cloneNode(true));
    for (const e of els) {
      const c = e.cloneNode(true) as Element;
      c.removeAttribute(LOCK);
      const M = parentMatrix(e, root);
      svg.appendChild(c);
      applyMatrix(c, M);
    }
    return new XMLSerializer().serializeToString(svg);
  }
  copy(): string {
    const m = this.selectionMarkup();
    if (m) {
      this.clip = m;
      this.pasteCount = 0;
    }
    return m;
  }
  /** Import SVG markup into the current scope. Returns false if it is not SVG. */
  pasteMarkup(text: string): boolean {
    const root = this.root;
    if (!root) return false;
    let parsed: SVGSVGElement;
    try {
      parsed = parseSvg(text).root;
    } catch {
      return false;
    }
    const same = text === this.clip;
    if (same) this.pasteCount++;
    // Rename incoming ids that clash with ours, and fix references inside the pasted fragment.
    const taken = new Set(Array.from(root.querySelectorAll("[id]")).map((e) => e.id));
    for (const e of Array.from(parsed.querySelectorAll("[id]"))) {
      if (!taken.has(e.id)) continue;
      const old = e.id;
      let k = 2;
      while (taken.has(`${old}-${k}`) || parsed.querySelector(`[id="${CSS.escape(`${old}-${k}`)}"]`)) k++;
      const id = `${old}-${k}`;
      e.id = id;
      for (const x of Array.from(parsed.querySelectorAll("*")))
        for (const a of Array.from(x.attributes)) {
          if ((a.name === "href" || a.name === "xlink:href") && a.value === "#" + old) a.value = "#" + id;
          else if (a.value.includes(`#${old}`)) a.value = a.value.replace(new RegExp(`url\\((\\s*['"]?)#${old.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(['"]?\\s*)\\)`, "g"), `url($1#${id}$2)`);
        }
    }
    const defs = ensureDefs(root);
    const added: Element[] = [];
    const scope = this.scopeEl;
    const toScope = this.toScope;
    // Pasted content is in the pasted svg's user space; place it in ours as is (same units).
    const pvb = viewBox(parsed);
    const sameOrigin = same || !parsed.getAttribute("viewBox");
    for (const c of Array.from(parsed.children)) {
      if (c.localName === "defs") {
        for (const d of Array.from(c.children)) defs.appendChild(d);
        continue;
      }
      if (c.localName === "style" || c.localName === "linearGradient" || c.localName === "radialGradient" || c.localName === "clipPath" || c.localName === "mask" || c.localName === "symbol" || c.localName === "filter" || c.localName === "pattern" || c.localName === "marker") {
        defs.appendChild(c);
        continue;
      }
      if (!isGraphic(c)) continue;
      scope.appendChild(c);
      added.push(c);
    }
    if (!added.length) return true;
    // Foreign pastes land centred in the view; repeated pastes of our own copy step down-right.
    if (sameOrigin) {
      const off = this.pasteCount * 10;
      if (off) this.transform(added, translate(off, off));
    } else {
      const b = this.box(added);
      const c = this.viewCenter();
      if (b) this.transform(added, translate(c.x - (b.x + b.w / 2), c.y - (b.y + b.h / 2)));
    }
    void pvb;
    void toScope;
    this.sel = added;
    this.commit();
    return true;
  }
  get clipboard() {
    return this.clip;
  }
  /** Centre of the visible canvas area in document coordinates. */
  viewCenter(): Pt {
    const pg = this.page;
    return { x: pg.x + (this.vp.w / 2 - this.view.x) / this.view.zoom, y: pg.y + (this.vp.h / 2 - this.view.y) / this.view.zoom };
  }

  /** Embed a raster image (data URL) at the centre of the view, fitted to the page. */
  insertImage(href: string, w: number, h: number) {
    if (!this.root) return;
    const pg = this.page;
    const s = Math.min(1, (pg.w * 0.8) / w, (pg.h * 0.8) / h);
    const c = this.viewCenter();
    const toS = this.toScope;
    const p = ap(toS, { x: c.x - (w * s) / 2, y: c.y - (h * s) / 2 });
    const el = this.make("image", { x: p.x, y: p.y, width: w * s, height: h * s, href });
    void XLINK_NS;
    this.sel = [el];
    this.commit();
  }

  // ----- view -----
  /** Zoom to z keeping the screen point (viewport px) fixed. */
  zoomTo(z: number, at: Pt = { x: this.vp.w / 2, y: this.vp.h / 2 }) {
    const pg = this.page;
    const zz = Math.max(0.02, Math.min(64, z));
    const dx = pg.x + (at.x - this.view.x) / this.view.zoom,
      dy = pg.y + (at.y - this.view.y) / this.view.zoom;
    this.view = { zoom: zz, x: at.x - (dx - pg.x) * zz, y: at.y - (dy - pg.y) * zz };
    this.emit();
  }
  zoomBy(f: number, at?: Pt) {
    this.zoomTo(this.view.zoom * f, at);
  }
  /** Fit a box (document coordinates; default the page) into the viewport. */
  fit(b: Box | null = null) {
    const pg = this.page;
    const box = b && b.w > 0 && b.h > 0 ? b : pg;
    const pad = Math.min(48, this.vp.w * 0.08);
    const z = Math.max(0.02, Math.min(64, Math.min((this.vp.w - pad * 2) / box.w, (this.vp.h - pad * 2) / box.h)));
    this.view = { zoom: z, x: this.vp.w / 2 - (box.x + box.w / 2 - pg.x) * z, y: this.vp.h / 2 - (box.y + box.h / 2 - pg.y) * z };
    this.needsFit = false;
    this.emit();
  }
  panBy(dx: number, dy: number) {
    this.view = { ...this.view, x: this.view.x + dx, y: this.view.y + dy };
    this.emit();
  }
  setTool(tool: ToolId) {
    this.tool = tool;
    this.emit();
  }

  // ----- cursor position (its own channel so mouse moves do not re-render every panel) -----
  cursor: Pt | null = null;
  private cls = new Set<() => void>();
  onCursor = (fn: () => void) => {
    this.cls.add(fn);
    return () => void this.cls.delete(fn);
  };
  setCursor(p: Pt | null) {
    this.cursor = p;
    for (const fn of this.cls) fn();
  }

  /** The text element being edited in place, if any. */
  editingText: Element | null = null;

  /** Node tool actions on the selected nodes of the selected path. */
  nodeAction(kind: "smooth" | "corner" | "delete" | "break") {
    const el = this.sel[0];
    if (!el || el.localName !== "path" || !this.nodeSel.length) return;
    const subs = this.nodesOf(el);
    if (!subs) return;
    const picked = this.nodeSel.filter((n) => subs[n.s]?.nodes[n.k]);
    if (kind === "delete") {
      const bySub = new Map<number, number[]>();
      for (const n of picked) bySub.set(n.s, [...(bySub.get(n.s) ?? []), n.k]);
      for (const [si, ks] of bySub) subs[si].nodes = subs[si].nodes.filter((_, k) => !ks.includes(k));
      const left = subs.filter((s) => s.nodes.length >= 2);
      this.nodeSel = [];
      if (!left.length) {
        el.remove();
        this.sel = [];
      } else this.writeNodes(el, left);
    } else if (kind === "break") {
      // Open a closed subpath at the first selected node.
      const n = picked[0];
      const sub = subs[n.s];
      if (sub.closed) {
        sub.nodes = [...sub.nodes.slice(n.k), ...sub.nodes.slice(0, n.k)];
        sub.nodes.push({ ...sub.nodes[0], out: null });
        sub.nodes[0] = { ...sub.nodes[0], in: null };
        sub.closed = false;
      } else if (n.k > 0 && n.k < sub.nodes.length - 1) {
        const tail: Sub = { nodes: sub.nodes.slice(n.k).map((x, i) => (i ? x : { ...x, in: null })), closed: false };
        sub.nodes = sub.nodes.slice(0, n.k + 1).map((x, i, a) => (i === a.length - 1 ? { ...x, out: null } : x));
        subs.splice(n.s + 1, 0, tail);
      }
      this.nodeSel = [];
      this.writeNodes(el, subs);
    } else {
      for (const n of picked) {
        const sub = subs[n.s];
        if (kind === "smooth") smoothNodeAt(sub, n.k);
        else {
          sub.nodes[n.k].in = null;
          sub.nodes[n.k].out = null;
          sub.nodes[n.k].smooth = false;
        }
      }
      this.writeNodes(el, subs);
    }
    this.commit();
  }

  // ----- node editing -----
  nodesOf(el: Element): Sub[] | null {
    if (el.localName !== "path") return null;
    try {
      return toNodes(parsePath(el.getAttribute("d") ?? ""));
    } catch {
      return null;
    }
  }
  writeNodes(el: Element, subs: Sub[]) {
    el.setAttribute("d", serializePath(fromNodes(subs), { precision: 3 }));
  }
}

/** Make every subpath group wind clockwise-positive so a nonzero union fills overlaps. */
function windPositive(cmds: Cmd[]): Cmd[] {
  const subs = toNodes(cmds);
  if (!subs.length) return cmds;
  const areas = subs.map((s) => signedArea(s));
  let k = 0;
  areas.forEach((a, i) => {
    if (Math.abs(a) > Math.abs(areas[k])) k = i;
  });
  if (areas[k] >= 0) return fromNodes(subs);
  return fromNodes(subs.map(reverseSub));
}
function signedArea(s: Sub) {
  const pts: Pt[] = [];
  const n = s.nodes.length;
  for (let i = 0; i < n; i++) {
    const a = s.nodes[i],
      b = s.nodes[(i + 1) % n];
    if (i === n - 1 && !s.closed) break;
    const c1 = a.out ?? a,
      c2 = b.in ?? b;
    for (let t = 0; t < 1; t += 0.125) {
      const u = 1 - t;
      pts.push({ x: u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x, y: u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y });
    }
  }
  let A = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i],
      q = pts[(i + 1) % pts.length];
    A += p.x * q.y - q.x * p.y;
  }
  return A / 2;
}
function reverseSub(s: Sub): Sub {
  const nodes = [...s.nodes].reverse().map((n) => ({ ...n, in: n.out, out: n.in }));
  if (s.closed && nodes.length > 1) {
    // keep the same start node
    nodes.unshift(nodes.pop()!);
  }
  return { nodes, closed: s.closed };
}

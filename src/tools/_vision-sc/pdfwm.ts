// PDF watermark finder/remover on top of pdf-lib (MIT). Finds the common ways watermarks are stored:
// 1) Acrobat/Office "Artifact" marked content tagged /Subtype /Watermark,
// 2) optional-content layers (OCGs) named like "Watermark",
// 3) /Watermark (and optionally /Stamp) annotations,
// 4) form XObjects carrying Acrobat's watermark PieceInfo,
// 5) text objects whose plain text matches what the user types,
// 6) images or forms drawn on (almost) every page, which the user can pick.
// Only the matching byte ranges of each page's content stream are cut; everything else is kept as is.
import type { PDFDict, PDFDocument, PDFObject, PDFRef } from "pdf-lib";
import { cut, doOps, markedBlocks, parse, textBlocks, type Op, type Range } from "./content";

type Lib = typeof import("pdf-lib");

export type Repeated = { key: string; label: string; kind: "Image" | "Form"; pages: number; size: string };
export type Findings = {
  pages: number;
  artifact: number;
  layers: string[];
  layerBlocks: number;
  wmAnnots: number;
  stampAnnots: number;
  pieceForms: number;
  repeated: Repeated[];
};
export type Options = { artifact: boolean; layers: boolean; wmAnnots: boolean; stampAnnots: boolean; pieceForms: boolean; text: string; matchCase: boolean; repeated: string[] };

const WM = /water\s*mark|wasserzeichen|filigrane|marca de agua/i;

async function contentBytes(lib: Lib, doc: PDFDocument, pageNode: PDFDict): Promise<Uint8Array> {
  const { PDFArray, PDFName, PDFRawStream, decodePDFRawStream } = lib;
  const c = pageNode.get(PDFName.of("Contents"));
  const refs: PDFObject[] = [];
  const obj = c ? doc.context.lookup(c) : undefined;
  if (obj instanceof PDFArray) for (let i = 0; i < obj.size(); i++) refs.push(obj.get(i));
  else if (c) refs.push(c);
  const parts: Uint8Array[] = [];
  for (const r of refs) {
    const s = doc.context.lookup(r);
    if (s instanceof PDFRawStream) parts.push(decodePDFRawStream(s).decode());
    else if (s && "getContents" in (s as object)) parts.push((s as unknown as { getContents(): Uint8Array }).getContents());
  }
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length + 1, 0));
  let k = 0;
  for (const p of parts) {
    out.set(p, k);
    out[k + p.length] = 10;
    k += p.length + 1;
  }
  return out;
}

function nameDict(lib: Lib, doc: PDFDocument, d: PDFDict | undefined, key: string): Map<string, PDFObject> {
  const m = new Map<string, PDFObject>();
  if (!d) return m;
  const sub = d.lookup(lib.PDFName.of(key));
  if (sub instanceof lib.PDFDict) for (const [k, v] of sub.entries()) m.set(k.decodeText(), v);
  void doc;
  return m;
}

function textOf(lib: Lib, o: PDFObject | undefined): string {
  if (!o) return "";
  if (o instanceof lib.PDFString || o instanceof lib.PDFHexString) return o.decodeText();
  return o.toString();
}

const refKey = (o: PDFObject) => o.toString();

type PageInfo = { node: PDFDict; ops: Op[]; bytes: Uint8Array; xobj: Map<string, PDFObject>; props: Map<string, PDFObject> };

async function pagesInfo(lib: Lib, doc: PDFDocument): Promise<PageInfo[]> {
  const out: PageInfo[] = [];
  for (const p of doc.getPages()) {
    const bytes = await contentBytes(lib, doc, p.node);
    const res = p.node.Resources();
    out.push({ node: p.node, bytes, ops: parse(bytes), xobj: nameDict(lib, doc, res, "XObject"), props: nameDict(lib, doc, res, "Properties") });
  }
  return out;
}

function isArtifactWm(o: Op) {
  if (o.op !== "BDC" || o.args[0]?.t !== "name" || o.args[0].v !== "Artifact") return false;
  const d = o.args[1];
  return d?.t === "dict" && d.v.Subtype?.t === "name" && d.v.Subtype.v === "Watermark";
}

function wmLayerTest(lib: Lib, doc: PDFDocument) {
  return (pi: PageInfo, o: Op) => {
    if (o.op !== "BDC" || o.args[0]?.t !== "name" || o.args[0].v !== "OC" || o.args[1]?.t !== "name") return false;
    const ref = pi.props.get(o.args[1].v);
    const d = ref ? doc.context.lookup(ref) : undefined;
    return d instanceof lib.PDFDict && WM.test(textOf(lib, d.get(lib.PDFName.of("Name"))));
  };
}

function isPieceWm(lib: Lib, doc: PDFDocument, ref: PDFObject) {
  const x = doc.context.lookup(ref);
  const dict = x && "dict" in (x as object) ? (x as unknown as { dict: PDFDict }).dict : undefined;
  if (!dict) return false;
  const piece = dict.get(lib.PDFName.of("PieceInfo"));
  if (piece && /Watermark/.test(doc.context.lookup(piece)?.toString() ?? "")) return true;
  const oc = dict.get(lib.PDFName.of("OC"));
  const ocd = oc ? doc.context.lookup(oc) : undefined;
  return ocd instanceof lib.PDFDict && WM.test(textOf(lib, ocd.get(lib.PDFName.of("Name"))));
}

function annotSubtype(lib: Lib, doc: PDFDocument, a: PDFObject) {
  const d = doc.context.lookup(a);
  return d instanceof lib.PDFDict ? textOf(lib, d.get(lib.PDFName.of("Subtype"))).replace(/^\//, "") : "";
}

export async function analyse(lib: Lib, doc: PDFDocument): Promise<Findings> {
  const pages = await pagesInfo(lib, doc);
  const layerTest = wmLayerTest(lib, doc);
  const f: Findings = { pages: pages.length, artifact: 0, layers: [], layerBlocks: 0, wmAnnots: 0, stampAnnots: 0, pieceForms: 0, repeated: [] };
  // Layers declared in the catalog.
  const ocp = doc.catalog.lookup(lib.PDFName.of("OCProperties"));
  if (ocp instanceof lib.PDFDict) {
    const ocgs = ocp.lookup(lib.PDFName.of("OCGs"));
    if (ocgs instanceof lib.PDFArray)
      for (let i = 0; i < ocgs.size(); i++) {
        const g = ocgs.lookup(i);
        const nm = g instanceof lib.PDFDict ? textOf(lib, g.get(lib.PDFName.of("Name"))) : "";
        if (WM.test(nm)) f.layers.push(nm);
      }
  }
  const use = new Map<string, { pages: Set<number>; ref: PDFObject; name: string }>();
  const piece = new Set<string>();
  pages.forEach((pi, idx) => {
    f.artifact += markedBlocks(pi.ops, isArtifactWm).length;
    f.layerBlocks += markedBlocks(pi.ops, (o) => layerTest(pi, o)).length;
    for (const o of pi.ops) {
      if (o.op !== "Do" || o.args[0]?.t !== "name") continue;
      const ref = pi.xobj.get(o.args[0].v);
      if (!ref) continue;
      const k = refKey(ref);
      if (!use.has(k)) use.set(k, { pages: new Set(), ref, name: o.args[0].v });
      use.get(k)!.pages.add(idx);
      if (isPieceWm(lib, doc, ref)) piece.add(k);
    }
    const annots = pi.node.lookup(lib.PDFName.of("Annots"));
    if (annots instanceof lib.PDFArray)
      for (let i = 0; i < annots.size(); i++) {
        const st = annotSubtype(lib, doc, annots.get(i));
        if (st === "Watermark") f.wmAnnots++;
        if (st === "Stamp") f.stampAnnots++;
      }
  });
  f.pieceForms = piece.size;
  const min = Math.max(2, Math.ceil(pages.length * 0.6));
  for (const [k, u] of use) {
    if (u.pages.size < min || piece.has(k)) continue;
    const x = doc.context.lookup(u.ref);
    const dict = x && "dict" in (x as object) ? (x as unknown as { dict: PDFDict }).dict : undefined;
    const sub = dict ? textOf(lib, dict.get(lib.PDFName.of("Subtype"))).replace(/^\//, "") : "";
    const w = dict?.get(lib.PDFName.of("Width"))?.toString();
    const h = dict?.get(lib.PDFName.of("Height"))?.toString();
    f.repeated.push({ key: k, label: u.name, kind: sub === "Image" ? "Image" : "Form", pages: u.pages.size, size: w && h ? `${w} x ${h} px` : "" });
  }
  return f;
}

export async function remove(lib: Lib, doc: PDFDocument, o: Options): Promise<{ removed: number }> {
  const { PDFName, PDFArray } = lib;
  const pages = await pagesInfo(lib, doc);
  const layerTest = wmLayerTest(lib, doc);
  const needle = o.matchCase ? o.text.trim() : o.text.trim().toLowerCase();
  let removed = 0;
  const dropped: PDFRef[] = [];
  for (const pi of pages) {
    const ranges: Range[] = [];
    if (o.artifact) ranges.push(...markedBlocks(pi.ops, isArtifactWm));
    if (o.layers) ranges.push(...markedBlocks(pi.ops, (op) => layerTest(pi, op)));
    if (needle) ranges.push(...textBlocks(pi.ops, (s) => (o.matchCase ? s : s.toLowerCase()).includes(needle)));
    const names = new Set<string>();
    for (const [name, ref] of pi.xobj) {
      const k = refKey(ref);
      if ((o.pieceForms && isPieceWm(lib, doc, ref)) || o.repeated.includes(k)) names.add(name);
    }
    if (names.size) ranges.push(...doOps(pi.ops, names));
    if (ranges.length) {
      removed += ranges.length;
      const next = cut(pi.bytes, ranges);
      const old = pi.node.get(PDFName.of("Contents"));
      const oldObj = old ? doc.context.lookup(old) : undefined;
      if (old instanceof lib.PDFRef) dropped.push(old);
      if (oldObj instanceof PDFArray) for (let i = 0; i < oldObj.size(); i++) { const r = oldObj.get(i); if (r instanceof lib.PDFRef) dropped.push(r); }
      const ref = doc.context.register(doc.context.flateStream(next));
      pi.node.set(PDFName.of("Contents"), ref);
    }
    const annots = pi.node.lookup(PDFName.of("Annots"));
    if (annots instanceof PDFArray && (o.wmAnnots || o.stampAnnots)) {
      for (let i = annots.size() - 1; i >= 0; i--) {
        const st = annotSubtype(lib, doc, annots.get(i));
        if ((o.wmAnnots && st === "Watermark") || (o.stampAnnots && st === "Stamp")) {
          annots.remove(i);
          removed++;
        }
      }
    }
  }
  // Drop the old content streams so the cut watermark is not left behind in the file, unless another page still uses them.
  const live = new Set<string>();
  for (const pi of pages) {
    const c = pi.node.get(PDFName.of("Contents"));
    const o = c ? doc.context.lookup(c) : undefined;
    if (c) live.add(c.toString());
    if (o instanceof PDFArray) for (let i = 0; i < o.size(); i++) live.add(o.get(i).toString());
  }
  for (const r of dropped) if (!live.has(r.toString())) doc.context.delete(r);
  // Hide watermark layers in viewers that still find a reference to them.
  if (o.layers) {
    const ocp = doc.catalog.lookup(PDFName.of("OCProperties"));
    if (ocp instanceof lib.PDFDict) {
      const d = ocp.lookup(PDFName.of("D"));
      const ocgs = ocp.lookup(PDFName.of("OCGs"));
      if (d instanceof lib.PDFDict && ocgs instanceof PDFArray) {
        const off = doc.context.obj([]) as unknown as { push(o: PDFRef): void; size(): number };
        for (let i = 0; i < ocgs.size(); i++) {
          const g = ocgs.lookup(i);
          if (g instanceof lib.PDFDict && WM.test(textOf(lib, g.get(PDFName.of("Name"))))) off.push(ocgs.get(i) as PDFRef);
        }
        if (off.size()) d.set(PDFName.of("OFF"), off as unknown as PDFObject);
      }
    }
  }
  return { removed };
}

/** A three-page sample with a tagged "CONFIDENTIAL" watermark and a "DRAFT" footer, made on the fly. */
export async function makeSample(lib: Lib): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb, degrees, PDFOperator, PDFName, popGraphicsState, pushGraphicsState } = lib;
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const lines = [
    "Quarterly report",
    "",
    "Revenue grew 18% over the last quarter, driven by renewals and",
    "two new enterprise accounts. Costs stayed flat.",
    "",
    "Next steps: hire one support engineer, ship the mobile app,",
    "and review pricing for the starter plan.",
  ];
  for (let p = 1; p <= 3; p++) {
    const page = doc.addPage([595, 842]);
    page.drawText(`${lines[0]} - page ${p}`, { x: 60, y: 760, size: 22, font: bold, color: rgb(0.1, 0.1, 0.15) });
    lines.slice(1).forEach((l, i) => page.drawText(l, { x: 60, y: 720 - i * 20, size: 12, font, color: rgb(0.2, 0.2, 0.25) }));
    page.drawText("DRAFT - not for distribution", { x: 60, y: 40, size: 9, font, color: rgb(0.5, 0.5, 0.5) });
    const props = doc.context.obj({ Type: "Pagination", Subtype: "Watermark" });
    page.pushOperators(PDFOperator.of("BDC" as never, [PDFName.of("Artifact"), props as never]), pushGraphicsState());
    page.drawText("CONFIDENTIAL", { x: 130, y: 260, size: 64, font: bold, color: rgb(0.85, 0.2, 0.2), opacity: 0.25, rotate: degrees(40) });
    page.pushOperators(popGraphicsState(), PDFOperator.of("EMC" as never));
  }
  return doc.save();
}

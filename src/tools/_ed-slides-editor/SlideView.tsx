"use client";
// DOM rendering of a slide at its native size (1 CSS px = 1 pt); the caller scales it with a CSS transform.
// Used for the editing canvas, thumbnails and present mode. Also holds the rich text editable.
import { forwardRef, memo, useEffect, useImperativeHandle, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { isEmptyText, type Deck, type ImageObj, type LineObj, type Obj, type Para, type ShapeObj, type Slide, type TableObj, type TextBody } from "./model";
import { dashArray, linePaths, shapeD } from "./geometry";
import { applyParaPatch, applyRunPatch, buildHtml, deleteRange, getSelOffsets, insertText, locate, parseEditable, setSelOffsets, styleAt, totalLen, type RunStyle } from "./richtext";

/** Global CSS for slide text (bullets as pseudo-elements so they never get in the caret's way). */
export const SLIDE_CSS = `
.sle-p{position:relative;margin:0;white-space:pre-wrap;overflow-wrap:break-word;min-height:1em}
.sle-p[data-b]::before{content:attr(data-b);position:absolute;left:var(--bx);top:0;font-size:var(--bs);color:var(--bc);font-family:var(--bf);font-weight:400;font-style:normal;text-decoration:none}
.sle-ed{outline:none;cursor:text;user-select:text;-webkit-user-select:text}
.sle-ed:empty::after{content:"\\200b"}
.sle-static, .sle-static *{pointer-events:none!important}
`;

export type Hints = Partial<Record<NonNullable<Obj["ph"]>, string>>;

export type Editing = { id: string; cell?: [number, number]; node: ReactNode } | null;

function shadowFilter(o: Obj) {
  if (!o.shadow) return undefined;
  const d = o.shadow.dist * 0.707;
  return `drop-shadow(${d}px ${d}px ${o.shadow.blur / 2}px ${o.shadow.color}66)`;
}

function TextStatic({ tb, hint }: { tb: TextBody; hint?: string }) {
  if (hint && isEmptyText(tb)) {
    const p0 = tb.paras[0];
    const st = p0?.runs[0] ?? p0?.end ?? {};
    const hp: Para = { ...(p0 ?? { runs: [] }), runs: [{ ...st, text: hint }] };
    return <div style={{ opacity: 0.42 }} dangerouslySetInnerHTML={{ __html: buildHtml([hp]) }} />;
  }
  return <div dangerouslySetInnerHTML={{ __html: buildHtml(tb.paras) }} />;
}

export function textBoxStyle(tb: TextBody): CSSProperties {
  return {
    position: "absolute",
    inset: 0,
    display: "flex",
    flexDirection: "column",
    justifyContent: tb.anchor === "middle" ? "center" : tb.anchor === "bottom" ? "flex-end" : "flex-start",
    padding: `${tb.insetY ?? tb.inset}px ${tb.inset}px`,
  };
}

function ShapeView({ o, hint, editNode }: { o: ShapeObj; hint?: string; editNode?: ReactNode }) {
  const flip = o.flipH || o.flipV ? `translate(${o.flipH ? o.w : 0} ${o.flipV ? o.h : 0}) scale(${o.flipH ? -1 : 1} ${o.flipV ? -1 : 1})` : undefined;
  const hasShape = !!o.fill || (!!o.stroke && o.strokeW > 0);
  return (
    <>
      {hasShape ? (
        <svg width={Math.max(1, o.w)} height={Math.max(1, o.h)} style={{ position: "absolute", inset: 0, overflow: "visible", filter: shadowFilter(o) }} aria-hidden="true">
          <path d={shapeD(o)} transform={flip} fill={o.fill ?? "none"} stroke={o.stroke && o.strokeW > 0 ? o.stroke : "none"} strokeWidth={o.strokeW} strokeDasharray={dashArray(o.dash, o.strokeW)} strokeLinejoin="round" />
        </svg>
      ) : null}
      {o.text ? <div style={{ ...textBoxStyle(o.text), filter: hasShape ? undefined : shadowFilter(o) }}>{editNode ?? <TextStatic tb={o.text} hint={hint} />}</div> : null}
    </>
  );
}

function LineView({ o }: { o: LineObj }) {
  const { line, heads } = linePaths(o);
  return (
    <svg width={Math.max(1, o.w)} height={Math.max(1, o.h)} style={{ position: "absolute", inset: 0, overflow: "visible", filter: shadowFilter(o) }} aria-hidden="true">
      <path d={line} stroke="transparent" strokeWidth={Math.max(12, o.strokeW + 8)} fill="none" style={{ pointerEvents: "stroke" }} />
      <path d={line} stroke={o.stroke} strokeWidth={o.strokeW} strokeDasharray={dashArray(o.dash, o.strokeW)} strokeLinecap="round" fill="none" />
      {heads.map((d, i) => (
        <path key={i} d={d} fill={o.stroke} />
      ))}
    </svg>
  );
}

function ImageView({ o }: { o: ImageObj }) {
  const c = o.crop ?? { l: 0, t: 0, r: 0, b: 0 };
  const iw = o.w / Math.max(0.05, 1 - c.l - c.r),
    ih = o.h / Math.max(0.05, 1 - c.t - c.b);
  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden", filter: shadowFilter(o), transform: o.flipH || o.flipV ? `scale(${o.flipH ? -1 : 1},${o.flipV ? -1 : 1})` : undefined }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={o.src} alt="" draggable={false} style={{ position: "absolute", left: -c.l * iw, top: -c.t * ih, width: iw, height: ih, maxWidth: "none", userSelect: "none" }} />
      {o.stroke && o.strokeW ? <div style={{ position: "absolute", inset: 0, border: `${o.strokeW}px solid ${o.stroke}` }} /> : null}
    </div>
  );
}

function TableView({ o, edit }: { o: TableObj; edit?: Editing }) {
  return (
    <table style={{ position: "absolute", left: 0, top: 0, width: o.w, borderCollapse: "collapse", tableLayout: "fixed" }}>
      <colgroup>
        {o.colW.map((w, i) => (
          <col key={i} style={{ width: w }} />
        ))}
      </colgroup>
      <tbody>
        {o.cells.map((row, ri) => (
          <tr key={ri} style={{ height: o.rowH[ri] }}>
            {row.map((cell, ci) => {
              if (cell.merged) return null;
              const editing = edit?.cell && edit.cell[0] === ri && edit.cell[1] === ci;
              const tb = cell.text;
              return (
                <td
                  key={ci}
                  data-cell={`${ri},${ci}`}
                  colSpan={cell.span && cell.span > 1 ? cell.span : undefined}
                  rowSpan={cell.rowSpan && cell.rowSpan > 1 ? cell.rowSpan : undefined}
                  style={{ background: cell.fill ?? "transparent", border: o.borderW > 0 ? `${o.borderW}px solid ${o.border}` : "none", padding: `${tb.insetY ?? tb.inset}px ${tb.inset}px`, verticalAlign: tb.anchor === "middle" ? "middle" : tb.anchor === "bottom" ? "bottom" : "top", overflow: "hidden" }}
                >
                  {editing ? edit!.node : <TextStatic tb={tb} />}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ObjView({ o, ox, oy, top, hints, edit }: { o: Obj; ox: number; oy: number; top: boolean; hints?: Hints; edit?: Editing }) {
  const style: CSSProperties = {
    position: "absolute",
    left: o.x - ox,
    top: o.y - oy,
    width: Math.max(0, o.w),
    height: Math.max(0, o.h),
    transform: o.rot ? `rotate(${o.rot}deg)` : undefined,
    opacity: o.opacity < 1 ? o.opacity : undefined,
    pointerEvents: o.kind === "line" ? "none" : undefined,
  };
  const editingThis = edit && edit.id === o.id;
  return (
    <div data-oid={top ? o.id : undefined} style={style}>
      {o.kind === "shape" ? <ShapeView o={o} hint={o.ph ? hints?.[o.ph] : undefined} editNode={editingThis && !edit!.cell ? edit!.node : undefined} /> : null}
      {o.kind === "line" ? <LineView o={o} /> : null}
      {o.kind === "image" ? <ImageView o={o} /> : null}
      {o.kind === "table" ? <TableView o={o} edit={editingThis ? edit : null} /> : null}
      {o.kind === "group" ? o.children.map((c) => <ObjView key={c.id} o={c} ox={o.x} oy={o.y} top={false} />) : null}
    </div>
  );
}

type ViewProps = { slide: Slide; deck: Pick<Deck, "w" | "h">; interactive?: boolean; hints?: Hints; edit?: Editing; clip?: boolean };

function SlideViewInner({ slide, deck, interactive, hints, edit, clip = true }: ViewProps) {
  return (
    <div dir="ltr" className={interactive ? undefined : "sle-static"} style={{ position: "relative", width: deck.w, height: deck.h, overflow: clip ? "hidden" : "visible", textAlign: "left" }}>
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          background: slide.bg.color || "#ffffff",
          backgroundImage: slide.bg.image ? `url("${slide.bg.image}")` : undefined,
          backgroundSize: "cover",
          backgroundPosition: "center",
        }}
      />
      {slide.objs.map((o) => (
        <ObjView key={o.id} o={o} ox={0} oy={0} top hints={hints} edit={edit} />
      ))}
    </div>
  );
}

export const SlideView = memo(SlideViewInner);

/** A slide scaled to a given width, for thumbnails and previews. */
export const SlideThumb = memo(function SlideThumb({ slide, deck, width }: { slide: Slide; deck: Pick<Deck, "w" | "h">; width: number }) {
  const s = width / deck.w;
  return (
    <div style={{ width, height: deck.h * s, overflow: "hidden", position: "relative" }}>
      <div style={{ transform: `scale(${s})`, transformOrigin: "0 0", position: "absolute", left: 0, top: 0 }}>
        <SlideView slide={slide} deck={deck} />
      </div>
    </div>
  );
});

// ---------------- rich text editable ----------------

export type RichApi = {
  applyRun: (patch: Partial<RunStyle>) => void;
  applyPara: (patch: Partial<Para> | ((p: Para) => Partial<Para>)) => void;
};

type RichProps = {
  body: TextBody;
  onChange: (tb: TextBody, contentH: number) => void;
  onSel?: (st: RunStyle, p: Para) => void;
  onExit: () => void;
  selectAll?: boolean;
  label: string;
};

export const RichEditable = forwardRef<RichApi, RichProps>(function RichEditable({ body, onChange, onSel, onExit, selectAll, label }, ref) {
  const el = useRef<HTMLDivElement>(null);
  const paras = useRef<Para[]>(body.paras);
  const bodyRef = useRef(body);
  bodyRef.current = body;
  const cb = useRef({ onChange, onSel });
  cb.current = { onChange, onSel };
  const fallback = useRef(body.paras[0]);

  const report = (ps: Para[]) => {
    paras.current = ps;
    const h = el.current ? el.current.offsetHeight : 0;
    const tb = bodyRef.current;
    cb.current.onChange({ ...tb, paras: ps }, h + 2 * (tb.insetY ?? tb.inset));
  };
  const rerender = (ps: Para[], a: number, b = a) => {
    if (!el.current) return;
    el.current.innerHTML = buildHtml(ps);
    setSelOffsets(el.current, a, b);
    report(ps);
    emitSel();
  };
  const sel = (): [number, number] => (el.current && getSelOffsets(el.current)) || [totalLen(paras.current), totalLen(paras.current)];
  const emitSel = () => {
    const s = el.current && getSelOffsets(el.current);
    if (!s || !cb.current.onSel) return;
    const ps = paras.current;
    cb.current.onSel(styleAt(ps, s[0]), ps[locate(ps, s[0]).pi]);
  };

  useLayoutEffect(() => {
    const e = el.current!;
    e.innerHTML = buildHtml(body.paras);
    e.focus({ preventScroll: true });
    const n = totalLen(body.paras);
    setSelOffsets(e, selectAll ? 0 : n, n);
    emitSel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const on = () => emitSel();
    document.addEventListener("selectionchange", on);
    return () => document.removeEventListener("selectionchange", on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useImperativeHandle(ref, () => ({
    applyRun(patch) {
      const [a, b] = sel();
      rerender(applyRunPatch(paras.current, a, b, patch), a, b);
      el.current?.focus({ preventScroll: true });
    },
    applyPara(patch) {
      const [a, b] = sel();
      rerender(applyParaPatch(paras.current, a, b, patch), a, b);
      el.current?.focus({ preventScroll: true });
    },
  }));

  const onInput = () => {
    if (!el.current) return;
    const ps = parseEditable(el.current, fallback.current);
    const structural = ps.length !== paras.current.length || el.current.querySelector(":scope > :not(div)") != null;
    if (structural) {
      const [a, b] = sel();
      rerender(ps, a, b);
    } else report(ps);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === "Escape") {
      e.preventDefault();
      onExit();
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const [a, b] = sel();
      const ps = insertText(deleteRange(paras.current, a, b), a, "\n");
      rerender(ps, a + 1);
      return;
    }
    if (e.key === "Tab") {
      e.preventDefault();
      const [a, b] = sel();
      rerender(applyParaPatch(paras.current, a, b, (p) => ({ level: Math.max(0, Math.min(4, (p.level ?? 0) + (e.shiftKey ? -1 : 1))) })), a, b);
      return;
    }
    if (mod && !e.altKey && ["b", "i", "u"].includes(e.key.toLowerCase())) {
      e.preventDefault();
      const [a] = sel();
      const k = e.key.toLowerCase() as "b" | "i" | "u";
      const cur = styleAt(paras.current, a);
      const [s0, s1] = sel();
      rerender(applyRunPatch(paras.current, s0, s1, { [k]: !cur[k] }), s0, s1);
      return;
    }
    if (mod && e.key.toLowerCase() === "a") {
      e.preventDefault();
      if (el.current) setSelOffsets(el.current, 0, totalLen(paras.current));
    }
  };

  const onPaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const text = e.clipboardData.getData("text/plain");
    if (!text) return;
    const [a, b] = sel();
    const st = styleAt(paras.current, a);
    rerender(insertText(deleteRange(paras.current, a, b), a, text, st), a + text.replace(/\r\n/g, "\n").length);
  };

  return (
    <div
      ref={el}
      className="sle-ed"
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      aria-label={label}
      spellCheck
      onInput={onInput}
      onKeyDown={onKeyDown}
      onPaste={onPaste}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onBlur={() => report(el.current ? parseEditable(el.current, fallback.current) : paras.current)}
    />
  );
});

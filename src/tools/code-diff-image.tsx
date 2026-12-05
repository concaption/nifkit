"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, Controls, PaneHeader, Stat, Stats, fmt, type ToolProps, MoreOptions } from "./kit";
import { CanvasView, LSeg, PngActions, Sl, canvasBlob, Swatches, gradCss } from "./_creator/ui";
import { CODE_THEMES, GRADS, MONO, canvas, gradient, rr, slugify, type CodeTheme } from "./_creator/draw";
import { guessLang, highlight, LANGS, type Tok } from "./_creator/highlight";
import { collapse, diffLines, parseUnified, type DiffRow } from "./_creator/diff";

type Mode = "pair" | "unified";
type View = "unified" | "split";
type Opts = { rows: DiffRow[]; lang: string; theme: CodeTheme; bg: string; view: View; lines: boolean; fs: number; pad: number; title: string; chrome: boolean; gapLabel: string; minW: number };

const ADD = { bg: "rgba(46,160,67,0.20)", mark: "#3fb950" };
const DEL = { bg: "rgba(248,81,73,0.20)", mark: "#f85149" };

function tokens(rows: DiffRow[], lang: string): Tok[][] {
  const toks = highlight(rows.map((r) => (r.type === "gap" || r.type === "hunk" ? "" : r.text.replace(/\t/g, "  "))).join("\n"), lang);
  return rows.map((r, i) => (r.type === "hunk" ? [{ t: "comment", v: r.text }] : toks[i] ?? []));
}

function render(o: Opts, scale: number) {
  const meas = canvas(1, 1).ctx;
  meas.font = `${o.fs}px ${MONO}`;
  const cw = meas.measureText("M").width;
  const lh = Math.round(o.fs * 1.6);
  const ip = Math.round(o.fs * 1.2);
  const th = o.theme;
  const toks = tokens(o.rows, o.lang);
  const maxNo = Math.max(1, ...o.rows.map((r) => Math.max(r.a ?? 0, r.b ?? 0)));
  const numW = o.lines ? String(maxNo).length * cw + cw * 1.5 : 0;
  const markW = cw * 2;
  const textW = (r: number) => Array.from(toks[r].map((x) => x.v).join("")).length * cw;
  const head = o.chrome || o.title ? Math.round(o.fs * 2.6) : 0;

  // Build visual rows.
  type Cell = { row: number; side: "a" | "b" } | null;
  type VRow = { full?: number; l?: Cell; r?: Cell };
  const vrows: VRow[] = [];
  if (o.view === "unified") o.rows.forEach((_, i) => vrows.push({ full: i }));
  else {
    for (let i = 0; i < o.rows.length; ) {
      const r = o.rows[i];
      if (r.type === "gap" || r.type === "hunk") {
        vrows.push({ full: i });
        i++;
      } else if (r.type === "ctx") {
        vrows.push({ l: { row: i, side: "a" }, r: { row: i, side: "b" } });
        i++;
      } else {
        const dels: number[] = [], adds: number[] = [];
        while (i < o.rows.length && o.rows[i].type === "del") dels.push(i++);
        while (i < o.rows.length && o.rows[i].type === "add") adds.push(i++);
        for (let k = 0; k < Math.max(dels.length, adds.length); k++) vrows.push({ l: dels[k] != null ? { row: dels[k], side: "a" } : null, r: adds[k] != null ? { row: adds[k], side: "b" } : null });
      }
    }
  }
  let contentW: number;
  if (o.view === "unified") contentW = numW * (o.lines ? 2 : 0) + markW + Math.max(0, ...o.rows.map((_, i) => textW(i)));
  else {
    const half = Math.max(0, ...o.rows.map((_, i) => textW(i)));
    contentW = (numW + markW + half) * 2 + cw * 2;
  }
  const W = Math.ceil(Math.max(o.minW, contentW + ip * 2));
  const H = Math.ceil(head + vrows.length * lh + ip * 2 - (head ? ip * 0.4 : 0));
  const m = GRADS[o.bg] ? o.pad : 0;
  const { cv, ctx } = canvas(W + m * 2, H + m * 2, scale);
  const g = GRADS[o.bg];
  if (g) {
    ctx.fillStyle = gradient(ctx, W + m * 2, H + m * 2, g[0], g[1]);
    ctx.fillRect(0, 0, W + m * 2, H + m * 2);
  }
  ctx.save();
  if (m) {
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = Math.min(m, 48);
    ctx.shadowOffsetY = Math.min(m / 2, 20);
  }
  rr(ctx, m, m, W, H, 12);
  ctx.fillStyle = th.bg;
  ctx.fill();
  ctx.restore();
  ctx.save();
  rr(ctx, m, m, W, H, 12);
  ctx.clip();
  if (head) {
    const cy = m + head / 2 + ip * 0.2;
    if (o.chrome)
      ["#ff5f57", "#febc2e", "#28c840"].forEach((col, i) => {
        ctx.beginPath();
        ctx.arc(m + ip + i * o.fs * 1.25, cy, o.fs * 0.42, 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.fill();
      });
    if (o.title) {
      ctx.font = `${Math.round(o.fs * 0.9)}px ${MONO}`;
      ctx.fillStyle = th.title;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(o.title, m + W / 2, cy);
      ctx.textAlign = "left";
    }
  }
  const top = m + head + ip - (head ? ip * 0.4 : 0);
  ctx.font = `${o.fs}px ${MONO}`;
  ctx.textBaseline = "middle";
  const drawCell = (ri: number, side: "a" | "b" | "u", x: number, y: number, w: number, nums: number) => {
    const r = o.rows[ri];
    const kind = r.type === "add" ? ADD : r.type === "del" ? DEL : null;
    if (kind) {
      ctx.fillStyle = kind.bg;
      ctx.fillRect(x, y - lh / 2, w, lh);
    }
    let cx = x + cw * 0.5;
    ctx.textAlign = "right";
    ctx.fillStyle = th.ln;
    if (nums >= 1 && o.lines) {
      const nA = side === "b" ? r.b : side === "a" ? r.a : r.a;
      ctx.fillText(nA != null ? String(nA) : "", cx + numW - cw, y);
      cx += numW;
    }
    if (nums >= 2 && o.lines) {
      ctx.fillText(r.b != null ? String(r.b) : "", cx + numW - cw, y);
      cx += numW;
    }
    ctx.textAlign = "left";
    if (kind) {
      ctx.fillStyle = kind.mark;
      ctx.fillText(r.type === "add" ? "+" : "-", cx, y);
    }
    cx += markW;
    for (const tk of toks[ri]) {
      ctx.fillStyle = th[tk.t] ?? th.fg;
      ctx.fillText(tk.v, cx, y);
      cx += Array.from(tk.v).length * cw;
    }
  };
  vrows.forEach((v, n) => {
    const y = top + n * lh + lh / 2;
    if (v.full != null) {
      const r = o.rows[v.full];
      if (r.type === "gap") {
        ctx.fillStyle = th.bar;
        ctx.fillRect(m, y - lh / 2, W, lh);
        ctx.fillStyle = th.ln;
        ctx.textAlign = "center";
        ctx.fillText(fmt(o.gapLabel, { n: r.count ?? 0 }), m + W / 2, y);
        ctx.textAlign = "left";
      } else if (r.type === "hunk") {
        ctx.fillStyle = th.bar;
        ctx.fillRect(m, y - lh / 2, W, lh);
        ctx.fillStyle = th.comment;
        ctx.fillText(r.text, m + ip, y);
      } else drawCell(v.full, "u", m, y, W, 2);
      return;
    }
    const half = W / 2;
    if (v.l) drawCell(v.l.row, "a", m, y, half, 1);
    if (v.r) drawCell(v.r.row, "b", m + half, y, half, 1);
  });
  if (o.view === "split") {
    ctx.fillStyle = th.bar;
    ctx.fillRect(m + W / 2 - 0.5, top - ip * 0.3, 1, vrows.length * lh + ip * 0.6);
  }
  ctx.restore();
  return cv;
}

const BEFORE = `export async function getUser(id) {
  const res = await fetch("/api/users/" + id);
  const data = await res.json();
  return data;
}`;
const AFTER = `export async function getUser(id: string): Promise<User> {
  const res = await fetch(\`/api/users/\${id}\`);
  if (!res.ok) throw new Error(\`User \${id} not found\`);
  return res.json();
}`;

const PATCH = `diff --git a/src/config.ts b/src/config.ts
--- a/src/config.ts
+++ b/src/config.ts
@@ -4,7 +4,8 @@ export const config = {
   port: 3000,
-  retries: 1,
-  timeout: 5000,
+  retries: 3,
+  timeout: 10_000,
+  backoff: "exponential",
   cache: true,
   logLevel: "info",
 };`;

export default function CodeDiffImage({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("pair");
  const [before, setBefore] = useState(BEFORE);
  const [after, setAfter] = useState(AFTER);
  const [patch, setPatch] = useState("");
  const [lang, setLang] = useState("auto");
  const [theme, setTheme] = useState("midnight");
  const [bg, setBg] = useState("sunset");
  const [view, setView] = useState<View>("unified");
  const [lines, setLines] = useState(true);
  const [context, setContext] = useState("all");
  const [title, setTitle] = useState("user.ts");
  const [chrome, setChrome] = useState(true);
  const [fs, setFs] = useState(15);
  const [pad, setPad] = useState(56);
  const [minW, setMinW] = useState(480);

  const allRows = useMemo(() => (mode === "pair" ? diffLines(before, after) : parseUnified(patch)), [mode, before, after, patch]);
  const rows = useMemo(() => collapse(allRows, context === "all" ? -1 : +context), [allRows, context]);
  const sample = mode === "pair" ? after || before : patch.split("\n").map((l) => l.slice(1)).join("\n");
  const realLang = lang === "auto" ? guessLang(sample) : lang;
  const o = useMemo<Opts>(() => ({ rows, lang: realLang, theme: CODE_THEMES[theme], bg, view, lines, fs, pad, title, chrome, gapLabel: t.gap, minW }), [rows, realLang, theme, bg, view, lines, fs, pad, title, chrome, t.gap, minW]);
  const adds = allRows.filter((r) => r.type === "add").length;
  const dels = allRows.filter((r) => r.type === "del").length;

  return (
    <div className="space-y-4">
      <Controls>
        <LSeg
          label={t.input}
          value={mode}
          onChange={(v) => (setMode(v), v === "unified" && !patch && setPatch(PATCH))}
          options={[
            { value: "pair", label: t.beforeAfter },
            { value: "unified", label: t.unifiedDiff },
          ]}
        />
        <LSeg
          label={t.view}
          value={view}
          onChange={setView}
          options={[
            { value: "unified", label: t.viewUnified },
            { value: "split", label: t.viewSplit },
          ]}
        />
        <Swatches label={t.theme} value={theme} onChange={setTheme} options={Object.keys(CODE_THEMES).map((k) => ({ value: k, label: t["th_" + k] ?? k, css: `linear-gradient(135deg, ${CODE_THEMES[k].bg} 55%, ${CODE_THEMES[k].keyword} 55%)` }))} />
        <Swatches label={t.background} value={bg} onChange={setBg} options={Object.keys(GRADS).map((k) => ({ value: k, label: t["bg_" + k] ?? k, css: gradCss(GRADS[k]) }))} />
      </Controls>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-3 lg:sticky lg:top-20">
          <CanvasView label={t.previewAlt} deps={[o]} draw={() => (rows.length ? render(o, Math.min(2, window.devicePixelRatio || 1)) : null)} checker={bg === "none"} />
          <PngActions make={() => canvasBlob(render(o, 2))} filename={`${slugify(title.replace(/\.[^.]*$/, ""), "diff")}-diff.png`} t={t} c={c} />
          <Stats className="grid-cols-2 sm:grid-cols-2 lg:grid-cols-2">
            <Stat label={t.added} value={`+${adds}`} live />
            <Stat label={t.removed} value={`-${dels}`} live />
          </Stats>
        </div>
        <div className="space-y-4">
          <div className="panel space-y-3">
            {mode === "pair" ? (
              <>
                <div>
                  <PaneHeader label={t.before} htmlFor="cd-before">
                    <Button type="button" size="sm" variant="ghost" disabled={!before && !after} onClick={() => (setBefore(""), setAfter(""))}>
                      {c.clear}
                    </Button>
                  </PaneHeader>
                  <textarea id="cd-before" className="code-field min-h-36" dir="ltr" wrap="off" spellCheck={false} value={before} onChange={(e) => setBefore(e.target.value)} />
                </div>
                <div>
                  <PaneHeader label={t.after} htmlFor="cd-after" />
                  <textarea id="cd-after" className="code-field min-h-36" dir="ltr" wrap="off" spellCheck={false} value={after} onChange={(e) => setAfter(e.target.value)} />
                </div>
              </>
            ) : (
              <div>
                <PaneHeader label={t.patch} htmlFor="cd-patch">
                  <Button type="button" size="sm" variant="ghost" onClick={() => setPatch(PATCH)}>
                    {t.example}
                  </Button>
                </PaneHeader>
                <textarea id="cd-patch" className="code-field min-h-72" dir="ltr" wrap="off" spellCheck={false} value={patch} onChange={(e) => setPatch(e.target.value)} placeholder={t.patchPlaceholder} />
              </div>
            )}
            <Input label={t.title} value={title} onChange={(e) => setTitle(e.target.value)} dir="auto" />
          </div>
          <div className="panel space-y-4">
            <div className="flex flex-wrap items-end gap-4">
              <Select
                label={t.language}
                value={lang}
                onChange={setLang}
                searchable
                containerClassName="w-48"
                options={[{ value: "auto", label: `${t.auto} (${realLang})` }, ...Object.keys(LANGS).map((k) => ({ value: k, label: k }))]}
              />
              <Select
                label={t.context}
                value={context}
                onChange={setContext}
                containerClassName="w-40"
                options={[{ value: "all", label: t.allLines }, ...["0", "1", "2", "3", "5"].map((n) => ({ value: n, label: fmt(t.nLines, { n }) }))]}
              />
            </div>
            <Check label={t.lineNumbers} v={lines} set={setLines} />
            <MoreOptions c={c}>
              <div className="w-full space-y-3">
                <div className="space-y-4">
                  <Check label={t.window} v={chrome} set={setChrome} />
                  <Sl label={t.fontSize} v={fs} set={setFs} min={10} max={26} unit="px" />
                  <Sl label={t.padding} v={pad} set={setPad} min={0} max={128} step={4} unit="px" />
                  <Sl label={t.minWidth} v={minW} set={setMinW} min={200} max={1400} step={20} unit="px" />
                </div>
              </div>
            </MoreOptions>
          </div>
        </div>
      </div>
    </div>
  );
}

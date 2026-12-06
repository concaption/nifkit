"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Search } from "@/components/icons";
import { Check, Controls, ErrorText, FileDrop, Panel, Stat, Stats, fmt, formatBytes, type ToolProps } from "./kit";
import { FileLine, Progress } from "./_files-2/ui";

const BLOCK = 64 * 1024; // line index granularity
const NL = 10;

async function bytes(f: Blob, start: number, end: number) {
  return new Uint8Array(await f.slice(Math.max(0, start), Math.min(f.size, end)).arrayBuffer());
}
function countNl(b: Uint8Array, from = 0, to = b.length) {
  let n = 0;
  for (let i = b.indexOf(NL, from); i !== -1 && i < to; i = b.indexOf(NL, i + 1)) n++;
  return n;
}
/** Find needle in hay starting at `from`; ASCII case-insensitive when `fold`. */
function find(hay: Uint8Array, needle: Uint8Array, from: number, fold: boolean) {
  const n0 = needle[0];
  const alt = fold && n0 >= 65 && n0 <= 90 ? n0 + 32 : fold && n0 >= 97 && n0 <= 122 ? n0 - 32 : n0;
  const lc = (x: number) => (fold && x >= 65 && x <= 90 ? x + 32 : x);
  for (let i = from; i <= hay.length - needle.length; i++) {
    const h = hay[i];
    if (h !== n0 && h !== alt) continue;
    let ok = true;
    for (let j = 1; j < needle.length; j++)
      if (lc(hay[i + j]) !== lc(needle[j])) {
        ok = false;
        break;
      }
    if (ok) return i;
  }
  return -1;
}

type Hit = { offset: number; preview: string };

export default function LargeFileViewer({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [pageKb, setPageKb] = useState("64");
  const [enc, setEnc] = useState("utf-8");
  const [wrap, setWrap] = useState(false);
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState<{ text: string; start: number; end: number } | null>(null);
  const [history, setHistory] = useState<number[]>([]);
  const [index, setIndex] = useState<{ cum: Uint32Array; lines: number } | null>(null);
  const [idxPct, setIdxPct] = useState<number | null>(null);
  const [startLine, setStartLine] = useState<number | null>(null);
  const [q, setQ] = useState("");
  const [fold, setFold] = useState(true);
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [searchPct, setSearchPct] = useState<number | null>(null);
  const [gotoLine, setGotoLine] = useState<number | null>(null);
  const [gotoPct, setGotoPct] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const cancel = useRef({ idx: 0, search: 0 });

  const size = Number(pageKb) * 1024;
  const decode = useCallback((b: Uint8Array) => new TextDecoder(enc, { fatal: false }).decode(b), [enc]);

  /** Load the page that starts at `start` (already line aligned), cut at the last newline. */
  const load = useCallback(
    async (f: File, start: number) => {
      const b = await bytes(f, start, start + size);
      let end = start + b.length;
      if (end < f.size) {
        const nl = b.lastIndexOf(NL);
        if (nl > 0) end = start + nl + 1;
      }
      setPage({ text: decode(b.subarray(0, end - start)), start, end });
      setOffset(start);
    },
    [size, decode],
  );

  /** Move to the start of the line containing byte `pos`. */
  async function alignedStart(f: File, pos: number) {
    if (pos <= 0) return 0;
    const from = Math.max(0, pos - 64 * 1024);
    const b = await bytes(f, from, pos);
    const nl = b.lastIndexOf(NL);
    return nl === -1 ? from : from + nl + 1;
  }

  async function jump(pos: number, keepHistory = true) {
    if (!file) return;
    const s = await alignedStart(file, Math.min(Math.max(0, pos), Math.max(0, file.size - 1)));
    if (keepHistory && page) setHistory((h) => [...h.slice(-200), page.start]);
    await load(file, s);
  }

  // Line index in the background: newline count per 64 KB block, read 4 MB at a time.
  async function buildIndex(f: File) {
    const id = ++cancel.current.idx;
    const blocks = Math.ceil(f.size / BLOCK) || 1;
    const cum = new Uint32Array(blocks + 1);
    let lines = 0;
    const STEP = 64 * BLOCK;
    for (let pos = 0; pos < f.size; pos += STEP) {
      const b = await bytes(f, pos, pos + STEP);
      for (let o = 0; o < b.length; o += BLOCK) {
        const bi = (pos + o) / BLOCK;
        cum[bi] = lines;
        lines += countNl(b, o, Math.min(b.length, o + BLOCK));
      }
      if (id !== cancel.current.idx) return;
      setIdxPct(Math.min(100, ((pos + STEP) / f.size) * 100));
      await new Promise((r) => setTimeout(r, 0));
    }
    cum[blocks] = lines;
    const lastByte = f.size ? (await bytes(f, f.size - 1, f.size))[0] : NL;
    setIndex({ cum, lines: lines + (lastByte === NL ? 0 : 1) });
    setIdxPct(null);
  }

  useEffect(() => {
    if (!file || !index || !page) return setStartLine(null);
    let live = true;
    const bi = Math.floor(page.start / BLOCK);
    bytes(file, bi * BLOCK, page.start).then((b) => live && setStartLine(index.cum[bi] + countNl(b) + 1));
    return () => {
      live = false;
    };
  }, [file, index, page]);

  async function lineOffset(f: File, line: number) {
    if (!index) return 0;
    const target = Math.max(0, line - 1);
    let lo = 0,
      hi = index.cum.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (index.cum[mid] <= target) lo = mid;
      else hi = mid - 1;
    }
    let pos = lo * BLOCK;
    let need = target - index.cum[lo];
    if (!need) return pos;
    const b = await bytes(f, pos, pos + BLOCK * 2);
    let i = -1;
    while (need-- > 0) {
      i = b.indexOf(NL, i + 1);
      if (i === -1) return pos + b.length;
    }
    return pos + i + 1;
  }

  async function search() {
    if (!file || !q) return;
    const id = ++cancel.current.search;
    const needle = enc === "utf-8" ? new TextEncoder().encode(q) : Uint8Array.from([...q].map((ch) => ch.charCodeAt(0) & 255));
    const out: Hit[] = [];
    const STEP = 4 * 1024 * 1024;
    const overlap = needle.length - 1;
    setHits([]);
    for (let pos = 0; pos < file.size && out.length < 1000; pos += STEP) {
      const b = await bytes(file, pos, pos + STEP + overlap);
      for (let i = find(b, needle, 0, fold); i !== -1 && out.length < 1000; i = find(b, needle, i + 1, fold)) {
        if (i >= STEP) break;
        const ls = b.lastIndexOf(NL, i) + 1;
        let le = b.indexOf(NL, i);
        if (le === -1) le = b.length;
        out.push({ offset: pos + i, preview: decode(b.subarray(Math.max(ls, i - 60), Math.min(le, i + needle.length + 100))) });
      }
      if (id !== cancel.current.search) return;
      setSearchPct(Math.min(100, ((pos + STEP) / file.size) * 100));
      setHits([...out]);
      await new Promise((r) => setTimeout(r, 0));
    }
    setSearchPct(null);
  }

  function open(f: File) {
    cancel.current.idx++;
    cancel.current.search++;
    setFile(f);
    setHistory([]);
    setIndex(null);
    setHits(null);
    setErr(null);
    load(f, 0).catch((e) => setErr(String(e)));
    buildIndex(f).catch((e) => setErr(String(e)));
  }

  useEffect(() => {
    if (file) load(file, offset);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageKb, enc]);

  const lines = page ? page.text.split("\n") : [];
  if (lines.length && lines[lines.length - 1] === "") lines.pop();
  const pct = file && page ? Math.round((page.end / Math.max(1, file.size)) * 1000) / 10 : 0;
  const ql = q.toLowerCase();

  return (
    <div className="space-y-4">
      <FileDrop c={c} compact={!!file} onFiles={(f) => open(f[0])} hint={t.dropHint} />
      <ErrorText msg={err} />
      {file && page && (
        <>
          <FileLine name={file.name} size={formatBytes(file.size)} />
          <Stats>
            <Stat label={t.position} value={`${pct}%`} hint={`${page.start.toLocaleString()} - ${page.end.toLocaleString()} B`} />
            <Stat label={t.lines} value={index ? index.lines.toLocaleString() : idxPct !== null ? `${Math.round(idxPct)}%` : "-"} hint={index ? undefined : t.indexing} />
            <Stat label={t.firstLine} value={startLine ? startLine.toLocaleString() : "-"} />
            <Stat label={t.shown} value={lines.length.toLocaleString()} hint={formatBytes(page.end - page.start)} />
          </Stats>
          {idxPct !== null && <Progress value={idxPct} label={t.indexing} />}
          <Controls>
            <Select label={t.pageSize} value={pageKb} onChange={setPageKb} options={["16", "64", "256", "1024"].map((v) => ({ value: v, label: Number(v) >= 1024 ? `${Number(v) / 1024} MB` : `${v} KB` }))} containerClassName="w-32" />
            <Select label={t.encoding} value={enc} onChange={setEnc} options={[{ value: "utf-8", label: "UTF-8" }, { value: "windows-1252", label: "Windows-1252 / Latin-1" }, { value: "iso-8859-2", label: "ISO-8859-2" }, { value: "shift_jis", label: "Shift JIS" }, { value: "gbk", label: "GBK" }]} containerClassName="w-52" />
            <Check label={t.wrap} v={wrap} set={setWrap} />
            <div className="flex items-end gap-2">
              <NumberField label={t.gotoLine} value={gotoLine} allowEmpty min={1} onChange={setGotoLine} className="w-36" disabled={!index} />
              <Button variant="secondary" disabled={!index || !gotoLine} onClick={async () => file && gotoLine && jump(await lineOffset(file, gotoLine))}>
                {t.go}
              </Button>
            </div>
            <div className="flex items-end gap-2">
              <NumberField label={t.gotoPct} value={gotoPct} allowEmpty min={0} max={100} suffix="%" onChange={setGotoPct} className="w-32" />
              <Button variant="secondary" disabled={gotoPct === null} onClick={() => file && gotoPct !== null && jump(Math.floor((file.size * gotoPct) / 100))}>
                {t.go}
              </Button>
            </div>
          </Controls>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1">
              <IconButton label={t.start} variant="secondary" disabled={page.start === 0} onClick={() => jump(0)}>
                <ChevronsLeft size={16} className="rtl:rotate-180" />
              </IconButton>
              <IconButton
                label={t.prev}
                variant="secondary"
                disabled={page.start === 0}
                onClick={async () => {
                  if (history.length) {
                    const h = history[history.length - 1];
                    setHistory(history.slice(0, -1));
                    await load(file, h);
                  } else await jump(page.start - size, false);
                }}
              >
                <ChevronLeft size={16} className="rtl:rotate-180" />
              </IconButton>
              <IconButton label={t.next} variant="secondary" disabled={page.end >= file.size} onClick={() => (setHistory((h) => [...h.slice(-200), page.start]), load(file, page.end))}>
                <ChevronRight size={16} className="rtl:rotate-180" />
              </IconButton>
              <IconButton label={t.end} variant="secondary" disabled={page.end >= file.size} onClick={() => jump(file.size - size)}>
                <ChevronsRight size={16} className="rtl:rotate-180" />
              </IconButton>
            </div>
            <span className="text-xs text-text-tertiary">{t.memoryNote}</span>
          </div>
          <div className="overflow-auto rounded-xl border border-border bg-surface-section" style={{ maxHeight: 600 }}>
            <table className="w-full border-collapse font-mono text-[13px] leading-5" dir="ltr">
              <tbody>
                {lines.map((l, i) => (
                  <tr key={i}>
                    <td className="sticky start-0 select-none border-e border-border bg-surface-section px-2 text-end align-top text-text-muted">{startLine ? (startLine + i).toLocaleString() : ""}</td>
                    <td className={`px-3 align-top text-text-primary ${wrap ? "whitespace-pre-wrap break-all" : "whitespace-pre"}`}>
                      {q && (fold ? l.toLowerCase() : l).includes(fold ? ql : q) ? <Mark text={l} q={q} fold={fold} /> : l || " "}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Panel className="space-y-3">
            <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => (e.preventDefault(), search())}>
              <label className="min-w-0 flex-1 basis-56">
                <span className="label">{t.searchFile}</span>
                <input className="field" value={q} onChange={(e) => setQ(e.target.value)} dir="auto" />
              </label>
              <Check label={t.ignoreCase} v={fold} set={setFold} />
              <Button type="submit" variant="primary" className="gap-1.5" disabled={!q} isLoading={searchPct !== null}>
                <Search size={15} aria-hidden="true" />
                {t.findAll}
              </Button>
            </form>
            {searchPct !== null && <Progress value={searchPct} label={t.searching} />}
            {hits && (
              <>
                <p className="text-sm text-text-secondary">{hits.length >= 1000 ? t.manyHits : fmt(t.hits, { n: hits.length })}</p>
                {hits.length > 0 && (
                  <ul className="max-h-72 divide-y divide-border overflow-auto rounded-xl border border-border">
                    {hits.map((h, i) => (
                      <li key={i}>
                        <button type="button" onClick={() => jump(h.offset)} className="flex w-full gap-3 px-3 py-1.5 text-start transition-colors hover:bg-surface-section focus-visible:bg-surface-section focus-visible:outline-none">
                          <span className="w-24 shrink-0 font-mono text-xs text-text-tertiary" dir="ltr">{h.offset.toLocaleString()}</span>
                          <span className="min-w-0 truncate font-mono text-xs text-text-primary" dir="ltr">{h.preview}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}

function Mark({ text, q, fold }: { text: string; q: string; fold: boolean }) {
  const parts: React.ReactNode[] = [];
  const hay = fold ? text.toLowerCase() : text;
  const n = fold ? q.toLowerCase() : q;
  let i = 0;
  for (let j = hay.indexOf(n); j !== -1; j = hay.indexOf(n, j + n.length)) {
    parts.push(text.slice(i, j), <mark key={j} className="rounded-sm bg-semantic-warning/40 text-text-primary">{text.slice(j, j + n.length)}</mark>);
    i = j + n.length;
  }
  parts.push(text.slice(i));
  return <>{parts}</>;
}

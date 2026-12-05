"use client";
import { useCallback, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { ChevronLeft, Search, Sparkles } from "@/components/icons";
import { samplePng } from "./_developer-3/sample";
import { Check, Controls, ErrorText, FileDrop, Field, Panel, Segmented, Stat, Stats, baseName, copyText, download, fmt, formatBytes, type ToolProps } from "./kit";
import { KVList } from "./_developer-3/ui";
import { toB64 } from "./_developer-3/bytes";
import { cn } from "@/lib/utils";

const ROW_H = 22;
const VIEW_H = 480;
const MAX_SPACER = 8_000_000; // browsers cap element heights; past this the scrollbar is scaled
const MAX_FILE = 1024 ** 3;

const MAGIC: [number[], string][] = [
  [[0x89, 0x50, 0x4e, 0x47], "PNG"],
  [[0xff, 0xd8, 0xff], "JPEG"],
  [[0x47, 0x49, 0x46, 0x38], "GIF"],
  [[0x25, 0x50, 0x44, 0x46], "PDF"],
  [[0x50, 0x4b, 0x03, 0x04], "ZIP (DOCX, XLSX, JAR, APK)"],
  [[0x1f, 0x8b], "GZIP"],
  [[0x42, 0x5a, 0x68], "BZIP2"],
  [[0xfd, 0x37, 0x7a, 0x58, 0x5a], "XZ"],
  [[0x37, 0x7a, 0xbc, 0xaf], "7z"],
  [[0x52, 0x61, 0x72, 0x21], "RAR"],
  [[0x7f, 0x45, 0x4c, 0x46], "ELF"],
  [[0x4d, 0x5a], "Windows PE (MZ)"],
  [[0xcf, 0xfa, 0xed, 0xfe], "Mach-O"],
  [[0xca, 0xfe, 0xba, 0xbe], "Java class / Mach-O fat"],
  [[0x00, 0x61, 0x73, 0x6d], "WebAssembly"],
  [[0x49, 0x44, 0x33], "MP3 (ID3)"],
  [[0x66, 0x4c, 0x61, 0x43], "FLAC"],
  [[0x4f, 0x67, 0x67, 0x53], "Ogg"],
  [[0x1a, 0x45, 0xdf, 0xa3], "Matroska / WebM"],
  [[0x53, 0x51, 0x4c, 0x69, 0x74, 0x65], "SQLite"],
  [[0x42, 0x4d], "BMP"],
  [[0x49, 0x49, 0x2a, 0x00], "TIFF"],
  [[0x4d, 0x4d, 0x00, 0x2a], "TIFF"],
  [[0x00, 0x00, 0x01, 0x00], "ICO"],
  [[0x77, 0x4f, 0x46, 0x32], "WOFF2"],
  [[0x77, 0x4f, 0x46, 0x46], "WOFF"],
  [[0xef, 0xbb, 0xbf], "UTF-8 BOM"],
  [[0xff, 0xfe], "UTF-16 LE BOM"],
  [[0xfe, 0xff], "UTF-16 BE BOM"],
];

function detect(b: Uint8Array) {
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46) {
    const sub = String.fromCharCode(...b.subarray(8, 12));
    return sub === "WEBP" ? "WebP" : sub === "WAVE" ? "WAV" : sub === "AVI " ? "AVI" : "RIFF";
  }
  if (b.length >= 12 && String.fromCharCode(...b.subarray(4, 8)) === "ftyp") return `ISO BMFF ${String.fromCharCode(...b.subarray(8, 12)).trim()} (MP4, MOV, HEIC, AVIF)`;
  for (const [sig, name] of MAGIC) if (sig.every((x, i) => b[i] === x)) return name;
  return "";
}

const hx = (n: number, w = 2) => n.toString(16).toUpperCase().padStart(w, "0");
const printable = (x: number) => (x >= 0x20 && x < 0x7f ? String.fromCharCode(x) : ".");

function parseOffset(s: string): number | null {
  const x = s.trim().toLowerCase();
  if (/^0x[0-9a-f]+$/.test(x)) return parseInt(x.slice(2), 16);
  if (/^[0-9]+$/.test(x)) return parseInt(x, 10);
  if (/^[0-9a-f]+h?$/.test(x)) return parseInt(x.replace(/h$/, ""), 16);
  return null;
}

function findBytes(hay: Uint8Array, needle: Uint8Array, from: number, ci: boolean) {
  if (!needle.length) return -1;
  const low = (x: number) => (ci && x >= 0x41 && x <= 0x5a ? x + 32 : x);
  const first = low(needle[0]);
  const n = needle.length;
  const scan = (a: number, b: number) => {
    for (let i = a; i <= b - n; i++) {
      if (low(hay[i]) !== first) continue;
      let j = 1;
      while (j < n && low(hay[i + j]) === low(needle[j])) j++;
      if (j === n) return i;
    }
    return -1;
  };
  const r = scan(from, hay.length);
  return r >= 0 ? r : scan(0, Math.min(hay.length, from + n - 1));
}

function findBack(hay: Uint8Array, needle: Uint8Array, from: number, ci: boolean) {
  const low = (x: number) => (ci && x >= 0x41 && x <= 0x5a ? x + 32 : x);
  const n = needle.length;
  const at = (i: number) => {
    for (let j = 0; j < n; j++) if (low(hay[i + j]) !== low(needle[j])) return false;
    return true;
  };
  for (let i = Math.min(from, hay.length - n); i >= 0; i--) if (at(i)) return i;
  for (let i = hay.length - n; i > from; i--) if (at(i)) return i;
  return -1;
}

export default function HexViewer({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [data, setData] = useState<Uint8Array | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [perRow, setPerRow] = useState(16);
  const [scrollTop, setScrollTop] = useState(0);
  const [sel, setSel] = useState<{ a: number; b: number }>({ a: 0, b: 0 });
  const [anchor, setAnchor] = useState(0);
  const [query, setQuery] = useState("");
  const [qMode, setQMode] = useState<"text" | "hex">("text");
  const [ci, setCi] = useState(true);
  const [searchMsg, setSearchMsg] = useState("");
  const [gotoText, setGotoText] = useState("");
  const [le, setLe] = useState<"le" | "be">("le");
  const box = useRef<HTMLDivElement>(null);

  const load = async (f: File) => {
    setErr(null);
    if (f.size > MAX_FILE) return setErr(fmt(t.tooBig, { max: formatBytes(MAX_FILE) }));
    setBusy(true);
    try {
      const buf = new Uint8Array(await f.arrayBuffer());
      setFile(f);
      setData(buf);
      setSel({ a: 0, b: 0 });
      setAnchor(0);
      setScrollTop(0);
      if (box.current) box.current.scrollTop = 0;
    } catch {
      setErr(c.error);
    } finally {
      setBusy(false);
    }
  };

  const len = data?.length ?? 0;
  const rows = Math.max(1, Math.ceil(len / perRow));
  const fullH = rows * ROW_H;
  const spacer = Math.min(fullH, MAX_SPACER);
  const scaled = fullH > MAX_SPACER;
  const visible = Math.ceil(VIEW_H / ROW_H) + 1;
  const firstRow = scaled ? Math.round((scrollTop / Math.max(1, spacer - VIEW_H)) * Math.max(0, rows - visible + 1)) : Math.floor(scrollTop / ROW_H);
  const top = scaled ? scrollTop : firstRow * ROW_H;

  const scrollToOffset = useCallback(
    (off: number) => {
      const el = box.current;
      if (!el) return;
      const row = Math.floor(off / perRow);
      const cur = scaled ? firstRow : Math.floor(el.scrollTop / ROW_H);
      if (row >= cur && row < cur + visible - 2) return;
      const target = Math.max(0, row - 3);
      el.scrollTop = scaled ? (target / Math.max(1, rows - visible + 1)) * (spacer - VIEW_H) : target * ROW_H;
      setScrollTop(el.scrollTop);
    },
    [perRow, scaled, firstRow, visible, rows, spacer],
  );

  const select = (a: number, b: number, extend = false) => {
    if (!data) return;
    const clamp = (x: number) => Math.max(0, Math.min(len - 1, x));
    if (extend) {
      setSel({ a: Math.min(anchor, clamp(b)), b: Math.max(anchor, clamp(b)) });
    } else {
      setAnchor(clamp(a));
      setSel({ a: clamp(a), b: clamp(b) });
    }
    scrollToOffset(clamp(b));
  };

  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    const off = (e.target as HTMLElement).closest<HTMLElement>("[data-o]")?.dataset.o;
    if (off === undefined) return;
    const o = +off;
    select(o, o, e.shiftKey);
    box.current?.focus();
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!data) return;
    const cur = sel.b === anchor ? sel.a : sel.b;
    const d: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -perRow, ArrowDown: perRow, PageUp: -perRow * (visible - 2), PageDown: perRow * (visible - 2) };
    if (e.key in d) {
      e.preventDefault();
      const n = cur + d[e.key];
      select(n, n, e.shiftKey);
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      const n = e.key === "Home" ? (e.ctrlKey || e.metaKey ? 0 : cur - (cur % perRow)) : e.ctrlKey || e.metaKey ? len - 1 : cur - (cur % perRow) + perRow - 1;
      select(n, n, e.shiftKey);
    }
  };

  const needle = useMemo(() => {
    if (!query) return null;
    if (qMode === "text") return new TextEncoder().encode(query);
    const h = query.replace(/0x/gi, "").replace(/[^0-9a-f]/gi, "");
    if (!h || h.length % 2) return null;
    return Uint8Array.from(h.match(/../g)!, (x) => parseInt(x, 16));
  }, [query, qMode]);

  const search = (dir: 1 | -1) => {
    if (!data || !needle) return setSearchMsg(qMode === "hex" && query ? t.badHex : "");
    const i = dir === 1 ? findBytes(data, needle, sel.a + 1, qMode === "text" && ci) : findBack(data, needle, sel.a - 1, qMode === "text" && ci);
    if (i < 0) return setSearchMsg(t.notFound);
    setSearchMsg(fmt(t.foundAt, { hex: "0x" + hx(i, 8), dec: i.toLocaleString() }));
    setAnchor(i);
    setSel({ a: i, b: i + needle.length - 1 });
    scrollToOffset(i);
  };

  const selBytes = data ? data.subarray(sel.a, sel.b + 1) : new Uint8Array();
  const inspector = useMemo(() => {
    if (!data) return [];
    const o = sel.a;
    const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const L = le === "le";
    const left = len - o;
    const row = (label: string, need: number, f: () => string) => ({ label, value: left >= need ? f() : "" });
    let utf = "";
    try {
      const s = new TextDecoder("utf-8", { fatal: true }).decode(data.subarray(o, Math.min(len, o + 4)));
      utf = [...s][0] ?? "";
    } catch {
      for (const n of [3, 2, 1]) {
        try {
          utf = [...new TextDecoder("utf-8", { fatal: true }).decode(data.subarray(o, Math.min(len, o + n)))][0] ?? "";
          break;
        } catch {
          /* keep trying shorter */
        }
      }
    }
    return [
      row(t.binary, 1, () => data[o].toString(2).padStart(8, "0")),
      row("uint8", 1, () => String(dv.getUint8(o))),
      row("int8", 1, () => String(dv.getInt8(o))),
      row("uint16", 2, () => String(dv.getUint16(o, L))),
      row("int16", 2, () => String(dv.getInt16(o, L))),
      row("uint32", 4, () => String(dv.getUint32(o, L))),
      row("int32", 4, () => String(dv.getInt32(o, L))),
      row("uint64", 8, () => dv.getBigUint64(o, L).toString()),
      row("int64", 8, () => dv.getBigInt64(o, L).toString()),
      row("float32", 4, () => String(dv.getFloat32(o, L))),
      row("float64", 8, () => String(dv.getFloat64(o, L))),
      row(t.utf8Char, 1, () => (utf ? `${utf} (U+${hx(utf.codePointAt(0)!, 4)})` : "")),
      row(t.unixTime, 4, () => new Date(dv.getUint32(o, L) * 1000).toISOString()),
    ];
  }, [data, sel.a, le, len, t]);

  const kind = data ? detect(data) : "";

  return (
    <div className="space-y-4">
      {!data ? (
        <>
          <FileDrop onFiles={(f) => f[0] && load(f[0])} c={c} hint={fmt(t.dropHint, { max: formatBytes(MAX_FILE) })} />
          <div className="flex justify-center">
            <Button variant="secondary" size="sm" className="gap-1.5" onClick={async () => load(await samplePng())}>
              <Sparkles size={15} aria-hidden="true" />
              {t.trySample}
            </Button>
          </div>
          {busy && <p className="text-sm text-text-secondary">{c.processing}</p>}
          <ErrorText msg={err} />
        </>
      ) : (
        <>
          <Stats>
            <Stat label={t.file} value={<span className="block truncate text-base">{file?.name}</span>} hint={formatBytes(len)} />
            <Stat label={t.bytes} value={len.toLocaleString()} hint={"0x" + hx(len)} />
            <Stat label={t.detected} value={<span className="text-base">{kind || t.unknown}</span>} />
          </Stats>
          <Controls>
            <Select label={t.perRow} value={String(perRow)} onChange={(v) => setPerRow(+v)} containerClassName="w-32" options={["8", "16", "24", "32"].map((v) => ({ value: v, label: v }))} />
            <div className="w-44">
              <Input
                label={t.goto}
                value={gotoText}
                onChange={(e) => setGotoText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  const o = parseOffset(gotoText);
                  if (o !== null) select(o, o);
                }}
                placeholder="0x1F0"
                dir="ltr"
                className="font-mono"
              />
            </div>
            <div className="min-w-56 flex-1">
              <Input
                label={t.search}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSearchMsg("");
                }}
                onKeyDown={(e) => e.key === "Enter" && search(e.shiftKey ? -1 : 1)}
                placeholder={qMode === "hex" ? "DE AD BE EF" : t.searchPh}
                dir="ltr"
                className="font-mono"
              />
            </div>
            <Field label={t.searchAs}>
              <Segmented
                value={qMode}
                onChange={setQMode}
                label={t.searchAs}
                options={[
                  { value: "text", label: t.text },
                  { value: "hex", label: "Hex" },
                ]}
              />
            </Field>
            {qMode === "text" && <Check label={t.ignoreCase} v={ci} set={setCi} />}
            <div className="flex gap-1.5">
              <Button variant="secondary" onClick={() => search(-1)} disabled={!query} aria-label={t.prev}>
                <ChevronLeft size={16} aria-hidden="true" />
              </Button>
              <Button className="gap-1.5" onClick={() => search(1)} disabled={!query}>
                <Search size={16} aria-hidden="true" />
                {t.findNext}
              </Button>
            </div>
          </Controls>
          {searchMsg && (
            <p role="status" className="text-sm text-text-secondary">
              {searchMsg}
            </p>
          )}

          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_24rem]">
            <div className="min-w-0 self-start xl:sticky xl:top-20">
              <div
                ref={box}
                tabIndex={0}
                role="grid"
                aria-label={t.hexView}
                dir="ltr"
                onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
                onClick={onClick}
                onKeyDown={onKey}
                className="relative overflow-auto rounded-2xl border border-border bg-surface-card font-mono text-[13px] shadow-card focus-visible:shadow-focus focus-visible:outline-none"
                style={{ height: VIEW_H }}
              >
                <div style={{ height: spacer }} />
                <div className="absolute start-0 top-0 min-w-full px-3" style={{ transform: `translateY(${top}px)` }}>
                  {Array.from({ length: visible }, (_, i) => firstRow + i)
                    .filter((r) => r < rows)
                    .map((r) => {
                      const start = r * perRow;
                      const cells = data.subarray(start, Math.min(len, start + perRow));
                      return (
                        <div key={r} className="flex whitespace-pre" style={{ height: ROW_H, lineHeight: `${ROW_H}px` }}>
                          <span className="me-4 select-none text-text-muted">{hx(start, len > 0xffffffff ? 10 : 8)}</span>
                          <span className="me-4">
                            {Array.from({ length: perRow }, (_, j) => {
                              const o = start + j;
                              const has = j < cells.length;
                              const on = has && o >= sel.a && o <= sel.b;
                              return (
                                <span key={j} data-o={has ? o : undefined} className={cn("inline-block w-[2.6ch] cursor-pointer text-center", j && j % 8 === 0 && "ms-[1ch]", on ? "rounded-sm bg-brand-primary text-brand-on-primary" : has && cells[j] === 0 ? "text-text-muted" : "text-text-primary")}>
                                  {has ? hx(cells[j]) : "  "}
                                </span>
                              );
                            })}
                          </span>
                          <span className="text-text-secondary">
                            {Array.from(cells, (x, j) => {
                              const o = start + j;
                              const on = o >= sel.a && o <= sel.b;
                              return (
                                <span key={j} data-o={o} className={cn("cursor-pointer", on && "bg-brand-primary-light text-text-primary")}>
                                  {printable(x)}
                                </span>
                              );
                            })}
                          </span>
                        </div>
                      );
                    })}
                </div>
              </div>
              <p className="mt-1 text-xs text-text-tertiary">{t.keysHint}</p>
            </div>

            <div className="space-y-4">
              <Panel className="space-y-2">
                <div className="text-sm font-medium text-text-primary">{t.selection}</div>
                <div dir="ltr" className="font-mono text-xs text-text-secondary">
                  0x{hx(sel.a, 8)} - 0x{hx(sel.b, 8)} ({fmt(t.nBytes, { n: (sel.b - sel.a + 1).toLocaleString() })})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" variant="secondary" onClick={() => copyText(Array.from(selBytes.subarray(0, 1 << 20), (x) => hx(x)).join(" "))}>
                    {t.copyHex}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => copyText(new TextDecoder().decode(selBytes.subarray(0, 1 << 20)))}>
                    {t.copyText}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => copyText(toB64(selBytes.subarray(0, 1 << 20)))}>
                    Base64
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => copyText(`{ ${Array.from(selBytes.subarray(0, 1 << 16), (x) => "0x" + hx(x)).join(", ")} }`)}>
                    {t.copyC}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => download(new Blob([selBytes.slice()]), `${baseName(file?.name ?? "data")}-0x${hx(sel.a)}.bin`)}>
                    {c.download}
                  </Button>
                </div>
              </Panel>
              <Panel className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-text-primary">{t.inspector}</span>
                  <Segmented
                    value={le}
                    onChange={setLe}
                    label={t.endian}
                    options={[
                      { value: "le", label: t.little },
                      { value: "be", label: t.big },
                    ]}
                  />
                </div>
                <KVList c={c} rows={inspector.map((r) => ({ ...r, label: <span className="font-mono text-xs">{r.label}</span> }))} className="shadow-none" compact />
              </Panel>
              <Button
                variant="ghost"
                onClick={() => {
                  setData(null);
                  setFile(null);
                }}
              >
                {t.openOther}
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

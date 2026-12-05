"use client";
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Download, X } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, DownloadButton, ErrorText, Field, Output, Panel, Segmented, download, fmt, type ToolProps, MoreOptions } from "./kit";
import { buildZip } from "./_files/archive";
import { dirOf, fileNameOf, toCsv, type Entry } from "./_files/entries";
import { FolderDrop, Progress, TableBox, td, th } from "./_files/ui";
import { sampleImages } from "./_files/sample";

const pad2 = (n: number) => String(n).padStart(2, "0");
const BAD = /[<>:"/\\|?*\u0000-\u001f]/g;
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;

function splitName(name: string) {
  const i = name.lastIndexOf(".");
  return i > 0 ? [name.slice(0, i), name.slice(i)] : [name, ""];
}
function titleCase(s: string) {
  return s.toLowerCase().replace(/(^|[\s_\-.(])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
}
const sq = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
const ps = (s: string) => `'${s.replace(/'/g, "''")}'`;

export default function BatchRename({ t, c }: ToolProps) {
  const [items, setItems] = useState<Entry[]>([]);
  const [pattern, setPattern] = useState("{name}");
  const [find, setFind] = useState("");
  const [repl, setRepl] = useState("");
  const [regex, setRegex] = useState(false);
  const [matchCase, setMatchCase] = useState(false);
  const [caseMode, setCaseMode] = useState("keep");
  const [spaces, setSpaces] = useState("keep");
  const [extMode, setExtMode] = useState("keep");
  const [newExt, setNewExt] = useState("");
  const [start, setStart] = useState<number | null>(1);
  const [step, setStep] = useState<number | null>(1);
  const [padding, setPadding] = useState<number | null>(2);
  const [sort, setSort] = useState("added");
  const [keepFolders, setKeepFolders] = useState(true);
  const [script, setScript] = useState<"bash" | "ps" | "csv">("bash");
  const [zipPct, setZipPct] = useState<number | null>(null);

  const { names, regexErr } = useMemo(() => {
    let re: RegExp | null = null;
    let regexErr: string | null = null;
    if (find) {
      try {
        re = new RegExp(regex ? find : find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), matchCase ? "g" : "gi");
      } catch (e) {
        regexErr = e instanceof Error ? e.message : String(e);
      }
    }
    const names = items.map((e, i) => {
      const orig = e.file.name;
      let [base, ext] = splitName(orig);
      if (re) base = base.replace(re, repl);
      const d = new Date(e.file.lastModified);
      const num = String((start ?? 1) + i * (step ?? 1)).padStart(Math.max(0, padding ?? 0), "0");
      let out = pattern
        .replace(/\{name\}/g, base)
        .replace(/\{n\}/g, num)
        .replace(/\{date\}/g, `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`)
        .replace(/\{time\}/g, `${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`)
        .replace(/\{parent\}/g, fileNameOf(dirOf(e.path)) || "")
        .replace(/\{original\}/g, splitName(orig)[0])
        .replace(/\{kb\}/g, String(Math.round(e.file.size / 1024)));
      if (caseMode === "lower") out = out.toLowerCase();
      else if (caseMode === "upper") out = out.toUpperCase();
      else if (caseMode === "title") out = titleCase(out);
      else if (caseMode === "sentence") out = out.charAt(0).toUpperCase() + out.slice(1).toLowerCase();
      if (spaces === "dash") out = out.replace(/\s+/g, "-");
      else if (spaces === "under") out = out.replace(/\s+/g, "_");
      else if (spaces === "remove") out = out.replace(/\s+/g, "");
      else if (spaces === "trim") out = out.replace(/\s+/g, " ").trim();
      if (extMode === "lower") ext = ext.toLowerCase();
      else if (extMode === "upper") ext = ext.toUpperCase();
      else if (extMode === "change") ext = newExt.trim() ? "." + newExt.trim().replace(/^\.+/, "") : "";
      else if (extMode === "remove") ext = "";
      out = out.replace(BAD, "_").replace(/[. ]+$/, "");
      return (out || "file") + ext;
    });
    return { names, regexErr };
  }, [items, pattern, find, repl, regex, matchCase, caseMode, spaces, extMode, newExt, start, step, padding]);

  const finalPath = (i: number) => (keepFolders && dirOf(items[i].path) ? dirOf(items[i].path) + "/" : "") + names[i];
  const dupes = useMemo(() => {
    const count = new Map<string, number>();
    items.forEach((_, i) => {
      const k = finalPath(i).toLowerCase();
      count.set(k, (count.get(k) ?? 0) + 1);
    });
    return count;
  }, [names, items, keepFolders]); // eslint-disable-line react-hooks/exhaustive-deps
  const conflicts = items.filter((_, i) => (dupes.get(finalPath(i).toLowerCase()) ?? 0) > 1).length;
  const changed = items.filter((e, i) => e.file.name !== names[i]).length;

  const resort = (mode: string) => {
    setSort(mode);
    const cmp: Record<string, (a: Entry, b: Entry) => number> = {
      name: (a, b) => a.file.name.localeCompare(b.file.name, undefined, { numeric: true }),
      date: (a, b) => a.file.lastModified - b.file.lastModified,
      size: (a, b) => a.file.size - b.file.size,
      reverse: () => 0,
    };
    if (mode === "reverse") setItems([...items].reverse());
    else if (cmp[mode]) setItems([...items].sort(cmp[mode]));
  };
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const n = [...items];
    [n[i], n[j]] = [n[j], n[i]];
    setItems(n);
  };

  const scriptText = useMemo(() => {
    if (script === "csv") return toCsv([[t.colOld, t.colNew], ...items.map((e, i) => [e.path, finalPath(i)])]);
    const lines = items
      .map((e, i) => [e.path, (dirOf(e.path) ? dirOf(e.path) + "/" : "") + names[i]] as const)
      .filter(([a, b]) => a !== b)
      .map(([a, b]) => (script === "bash" ? `mv -n -- ${sq(a)} ${sq(b)}` : `Rename-Item -LiteralPath ${ps(a)} -NewName ${ps(b.split("/").pop()!)}`));
    return lines.join("\n");
  }, [script, items, names, keepFolders]); // eslint-disable-line react-hooks/exhaustive-deps

  const zip = async () => {
    setZipPct(0);
    try {
      const used = new Set<string>();
      const files = items.map((e, i) => {
        let p = finalPath(i);
        for (let k = 2; used.has(p.toLowerCase()); k++) p = finalPath(i).replace(/(\.[^./]*)?$/, (m) => ` (${k})${m}`);
        used.add(p.toLowerCase());
        return { path: p, data: e.file, date: new Date(e.file.lastModified) };
      });
      download(await buildZip(files, { level: 0, onProgress: setZipPct }), "renamed-files.zip");
    } finally {
      setZipPct(null);
    }
  };

  const tokens = ["{name}", "{n}", "{date}", "{time}", "{parent}", "{kb}"];

  return (
    <div className="space-y-4">
      <FolderDrop sample={{ label: t.trySample, load: () => sampleImages() }} c={c} onEntries={(l) => setItems((cur) => [...cur, ...l])} filesLabel={t.addFiles} folderLabel={t.addFolder} hint={t.dropHint} compact={items.length > 0} />

      <Panel className="space-y-4">
        <Field label={t.pattern} hint={t.patternHint}>
          <Input value={pattern} onChange={(e) => setPattern(e.target.value)} aria-label={t.pattern} dir="ltr" className="font-mono" />
        </Field>
        <div className="flex flex-wrap gap-1.5">
          {tokens.map((tok) => (
            <Button key={tok} size="sm" variant="secondary" className="font-mono" onClick={() => setPattern(pattern + tok)} title={t[`tok_${tok.slice(1, -1)}`]}>
              {tok}
            </Button>
          ))}
        </div>
        <MoreOptions c={c}>
          <div className="w-full space-y-4">
        <div className="flex flex-wrap items-end gap-4">
          <NumberField label={t.start} value={start} onChange={setStart} min={0} className="w-28" />
          <NumberField label={t.step} value={step} onChange={setStep} min={1} className="w-28" />
          <NumberField label={t.padding} value={padding} onChange={setPadding} min={0} max={10} className="w-28" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t.find}>
            <Input value={find} onChange={(e) => setFind(e.target.value)} aria-label={t.find} dir="auto" />
          </Field>
          <Field label={t.replace}>
            <Input value={repl} onChange={(e) => setRepl(e.target.value)} aria-label={t.replace} dir="auto" />
          </Field>
        </div>
        <div className="flex flex-wrap gap-x-6">
          <Check label={t.useRegex} v={regex} set={setRegex} />
          <Check label={t.matchCase} v={matchCase} set={setMatchCase} />
        </div>
        <ErrorText msg={regexErr && fmt(t.badRegex, { msg: regexErr })} />
        <div className="flex flex-wrap items-end gap-4">
          <Select
            label={t.case}
            value={caseMode}
            onChange={setCaseMode}
            containerClassName="w-44"
            options={[
              { value: "keep", label: t.keep },
              { value: "lower", label: t.lower },
              { value: "upper", label: t.upper },
              { value: "title", label: t.title },
              { value: "sentence", label: t.sentence },
            ]}
          />
          <Select
            label={t.spaces}
            value={spaces}
            onChange={setSpaces}
            containerClassName="w-48"
            options={[
              { value: "keep", label: t.keep },
              { value: "trim", label: t.spacesTrim },
              { value: "dash", label: t.spacesDash },
              { value: "under", label: t.spacesUnder },
              { value: "remove", label: t.spacesRemove },
            ]}
          />
          <Select
            label={t.extension}
            value={extMode}
            onChange={setExtMode}
            containerClassName="w-44"
            options={[
              { value: "keep", label: t.keep },
              { value: "lower", label: t.lower },
              { value: "upper", label: t.upper },
              { value: "change", label: t.extChange },
              { value: "remove", label: t.extRemove },
            ]}
          />
          {extMode === "change" && (
            <Field label={t.newExt} className="w-32">
              <Input value={newExt} onChange={(e) => setNewExt(e.target.value)} aria-label={t.newExt} dir="ltr" placeholder="jpg" />
            </Field>
          )}
          <Select
            label={t.order}
            value={sort}
            onChange={resort}
            containerClassName="w-44"
            options={[
              { value: "added", label: t.orderAdded },
              { value: "name", label: t.orderName },
              { value: "date", label: t.orderDate },
              { value: "size", label: t.orderSize },
              { value: "reverse", label: t.orderReverse },
            ]}
          />
        </div>
          </div>
        </MoreOptions>
      </Panel>

      {items.length > 0 && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-sm text-text-secondary">
              {fmt(t.summary, { n: items.length, changed })}
              {conflicts > 0 && <Badge variant="warning">{fmt(t.conflicts, { n: conflicts })}</Badge>}
            </div>
            <div className="flex flex-wrap gap-2">
              <Check label={t.keepFolders} v={keepFolders} set={setKeepFolders} />
              <Button size="sm" variant="ghost" onClick={() => setItems([])}>
                {c.clear}
              </Button>
              <Button size="sm" variant="primary" className="gap-1.5" isLoading={zipPct !== null} onClick={zip}>
                <Download size={15} aria-hidden="true" />
                {t.downloadZip}
              </Button>
            </div>
          </div>
          {zipPct !== null && <Progress value={zipPct} label={`${Math.round(zipPct)}%`} />}
          <TableBox className="max-h-[32rem]">
            <table className="w-full min-w-[560px]">
              <thead className="sticky top-0 border-b border-border bg-surface-section">
                <tr>
                  <th className={th}>{t.colOld}</th>
                  <th className={th}>{t.colNew}</th>
                  <th className={`${th} w-28`} />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.slice(0, 2000).map((e, i) => {
                  const dup = (dupes.get(finalPath(i).toLowerCase()) ?? 0) > 1;
                  return (
                    <tr key={i}>
                      <td className={`${td} max-w-0 text-text-secondary`}>
                        <div className="truncate" dir="auto" title={e.path}>
                          {e.path}
                        </div>
                      </td>
                      <td className={`${td} max-w-0`}>
                        <div className={`truncate font-medium ${dup ? "text-semantic-warning" : e.file.name !== names[i] ? "text-text-primary" : "text-text-tertiary"}`} dir="auto" title={finalPath(i)}>
                          {names[i]}
                          {RESERVED.test(names[i]) && <span className="ms-2 text-xs text-semantic-warning">{t.reserved}</span>}
                        </div>
                      </td>
                      <td className="px-2">
                        <div className="flex justify-end gap-0.5">
                          <IconButton label={c.moveUp} size="sm" disabled={i === 0} onClick={() => move(i, -1)}>
                            <ArrowUp aria-hidden="true" />
                          </IconButton>
                          <IconButton label={c.moveDown} size="sm" disabled={i === items.length - 1} onClick={() => move(i, 1)}>
                            <ArrowDown aria-hidden="true" />
                          </IconButton>
                          <IconButton label={c.remove} variant="danger" size="sm" onClick={() => setItems(items.filter((_, j) => j !== i))}>
                            <X aria-hidden="true" />
                          </IconButton>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableBox>

          <Panel className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-text-primary">{t.scriptTitle}</h2>
              <Segmented
                label={t.scriptTitle}
                value={script}
                onChange={setScript}
                options={[
                  { value: "bash", label: t.bash },
                  { value: "ps", label: "PowerShell" },
                  { value: "csv", label: "CSV" },
                ]}
              />
            </div>
            <p className="text-xs text-text-tertiary">{t.scriptHint}</p>
            <Output value={scriptText} c={c} label={script === "csv" ? t.mapping : t.script} rows={8} />
            <DownloadButton data={scriptText} filename={script === "bash" ? "rename.sh" : script === "ps" ? "rename.ps1" : "rename.csv"} c={c} />
          </Panel>
        </>
      )}
    </div>
  );
}

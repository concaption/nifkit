"use client";
import { useMemo, useState } from "react";
import { Check, Controls, MoreOptions, Panel, PaneHeader, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { ColPick, CsvDownload, LeadSource, Preview, ProgressBar, useCol, useJob, useLeads } from "./_outreach-2/LeadSource";
import { cleanName, properCase, splitFull, type NameOpts } from "./_outreach-2/names";
import { SAMPLE_LEADS } from "./_outreach-2/samples";
import { findCol, mapChunked, outName, type Table } from "./_outreach-2/table";

type Row = { first: string; last: string; changed: boolean; initial: boolean };

export default function LeadNameCleaner({ t, c }: ToolProps) {
  const leads = useLeads(SAMPLE_LEADS, "name");
  const { table } = leads;
  const [mode, setMode] = useState<"split" | "full">("split");
  const [fc, setFc] = useCol(leads, (h) => findCol(h, "first"));
  const [lc, setLc] = useCol(leads, (h) => findCol(h, "last"));
  const [nc, setNc] = useCol(leads, (h) => Math.max(0, findCol(h, "full")));
  const [caseMode, setCaseMode] = useState<"always" | "uniform" | "off">("always");
  const [prefixes, setPrefixes] = useState(true);
  const [suffixes, setSuffixes] = useState(true);
  const [emoji, setEmoji] = useState(true);
  const [brackets, setBrackets] = useState(true);
  const [afterSep, setAfterSep] = useState(true);
  const [nickname, setNickname] = useState(true);
  const [firstOnly, setFirstOnly] = useState(true);
  const [overwrite, setOverwrite] = useState(false);
  const [onlyChanged, setOnlyChanged] = useState(false);

  const opts: NameOpts = { prefixes, suffixes, emoji, brackets, afterSep, nickname };
  const cased = (s: string) => (caseMode === "off" ? s : properCase(s, caseMode === "uniform"));

  const job = useJob<Row[]>(
    (progress) =>
      mapChunked(
        table.rows,
        (r): Row => {
          let first = "";
          let last = "";
          let nick = "";
          if (mode === "full") {
            const raw = r[nc] ?? "";
            const cl = cleanName(raw, opts);
            const sp = splitFull(cl.name);
            first = sp.first;
            last = sp.last;
            nick = cl.nick;
          } else {
            const a = fc >= 0 ? cleanName(r[fc] ?? "", opts) : { name: "", nick: "" };
            const b = lc >= 0 ? cleanName(r[lc] ?? "", { ...opts, nickname: false }) : { name: "", nick: "" };
            first = a.name;
            last = b.name;
            nick = a.nick;
            // "John Smith" in the first-name column with an empty last name.
            if (!last && /\s/.test(first) && lc >= 0) {
              const sp = splitFull(first);
              first = sp.first;
              last = sp.last;
            }
          }
          if (nick) first = nick;
          if (firstOnly && mode === "split" && /\s/.test(first) && !/-/.test(first)) {
            const w = first.split(/\s+/);
            // Keep compound first names like "Mary Ann" only when the second word is not an initial.
            first = /^[A-Za-z]\.?$/.test(w[1]) ? w[0] : first;
          }
          first = cased(first);
          last = cased(last);
          const orig = mode === "full" ? [r[nc] ?? ""] : [fc >= 0 ? r[fc] ?? "" : "", lc >= 0 ? r[lc] ?? "" : ""];
          const changed = mode === "full" ? orig[0].trim() !== `${first} ${last}`.trim() : orig[0] !== first || orig[1] !== last;
          return { first, last, changed, initial: /^[A-Za-z]\.?$/.test(first) };
        },
        progress,
      ),
    [leads.version, mode, fc, lc, nc, caseMode, prefixes, suffixes, emoji, brackets, afterSep, nickname, firstOnly],
    [],
  );
  const res = job.value.length === table.rows.length ? job.value : [];

  const out = useMemo(() => {
    let headers: string[];
    let rows: string[][];
    if (overwrite && mode === "split") {
      headers = [...table.headers];
      if (fc < 0) headers.push("first_name");
      if (lc < 0) headers.push("last_name");
      rows = table.rows.map((r, i) => {
        const x = [...r];
        const v = res[i];
        if (!v) return x;
        if (fc >= 0) x[fc] = v.first;
        else x.push(v.first);
        if (lc >= 0) x[lc] = v.last;
        else x.push(v.last);
        return x;
      });
    } else {
      headers = [...table.headers, "first_name_clean", "last_name_clean"];
      rows = table.rows.map((r, i) => [...r, res[i]?.first ?? "", res[i]?.last ?? ""]);
    }
    const out: Table = { headers, rows };
    return { out, changed: res.filter((x) => x.changed).length, initials: res.filter((x) => x.initial).length, empty: res.filter((x) => !x.first).length };
  }, [res, table, overwrite, mode, fc, lc]);

  const view: Table = onlyChanged ? { headers: out.out.headers, rows: out.out.rows.filter((_, i) => res[i]?.changed) } : out.out;

  return (
    <div className="space-y-4">
      <Panel>
        <LeadSource leads={leads} t={t} c={c} sample={SAMPLE_LEADS} />
      </Panel>
      {table.headers.length > 0 && (
        <Controls>
          <Segmented
            label={t.mode}
            showLabel
            value={mode}
            onChange={setMode}
            options={[
              { value: "split", label: t.modeSplit },
              { value: "full", label: t.modeFull },
            ]}
          />
          {mode === "split" ? (
            <>
              <ColPick label={t.firstCol} headers={table.headers} value={fc} onChange={setFc} noneLabel={t.none} />
              <ColPick label={t.lastCol} headers={table.headers} value={lc} onChange={setLc} noneLabel={t.none} />
            </>
          ) : (
            <ColPick label={t.fullCol} headers={table.headers} value={nc} onChange={setNc} />
          )}
          <Segmented
            label={t.casing}
            showLabel
            value={caseMode}
            onChange={setCaseMode}
            options={[
              { value: "always", label: t.caseAlways },
              { value: "uniform", label: t.caseUniform },
              { value: "off", label: t.caseOff },
            ]}
          />
          <MoreOptions c={c} defaultOpen>
            <Check label={t.prefixes} v={prefixes} set={setPrefixes} />
            <Check label={t.suffixes} v={suffixes} set={setSuffixes} />
            <Check label={t.emoji} v={emoji} set={setEmoji} />
            <Check label={t.brackets} v={brackets} set={setBrackets} />
            <Check label={t.afterSep} v={afterSep} set={setAfterSep} />
            <Check label={t.nickname} v={nickname} set={setNickname} />
            {mode === "split" && <Check label={t.firstOnly} v={firstOnly} set={setFirstOnly} />}
            {mode === "split" && <Check label={t.overwrite} v={overwrite} set={setOverwrite} />}
          </MoreOptions>
        </Controls>
      )}
      {job.busy && table.rows.length > 5000 && <ProgressBar value={job.progress} label={fmt(t.working, { pct: Math.round(job.progress * 100) })} />}
      <Stats>
        <Stat label={t.rows} value={table.rows.length.toLocaleString()} />
        <Stat label={t.changed} value={out.changed.toLocaleString()} />
        <Stat label={t.initials} value={out.initials.toLocaleString()} hint={t.initialsHint} />
        <Stat label={t.emptyFirst} value={out.empty.toLocaleString()} />
      </Stats>
      <Panel className="space-y-3">
        <PaneHeader label={t.result}>
          <Check label={t.onlyChanged} v={onlyChanged} set={setOnlyChanged} />
          <CsvDownload table={out.out} delim={leads.delim} filename={outName(leads.fileName, "-names")} c={c} variant="primary" />
        </PaneHeader>
        <Preview headers={view.headers} rows={view.rows} t={t} />
      </Panel>
    </div>
  );
}

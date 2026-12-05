"use client";
import { useMemo, useState } from "react";
import { Globe } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Check, Controls, CopyButton, DownloadButton, Field, MoreOptions, Panel, Segmented, fmt, type ToolProps } from "./kit";
import { toCsv } from "./csv";
import { normalizeDomain, orgDomain, pool } from "./_outreach/doh";
import { rdap, type Rdap } from "./_outreach/rdap";
import { LevelBadge, NetNote, Table, type Level } from "./_outreach/ui";

const PREFIXES = ["get", "try", "use", "join", "go", "hello", "hey", "hi", "meet", "with", "team", "the", "my", "mail", "reach", "contact", "ask", "book", "grow", "work", "from", "letstalk", "workwith"];
const SUFFIXES = ["hq", "app", "team", "mail", "inc", "labs", "group", "global", "ai", "io", "co", "now", "online", "digital", "sales", "outreach", "growth", "hub", "pro", "solutions", "systems", "tech", "agency", "reach", "connect", "partners", "works", "studio"];
const TLDS = ["com", "co", "io", "net", "org", "ai", "us", "app", "info", "biz"];
const DEF_P = ["get", "try", "use", "join", "go", "hello", "meet", "with", "team"];
const DEF_S = ["hq", "app", "team", "mail", "inc", "labs", "group", "global"];
const DEF_T = ["com"];
const CHECK_MAX = 60;

function brandOf(input: string) {
  const s = input.trim().toLowerCase();
  if (!s) return "";
  const d = normalizeDomain(s);
  if (d && d.includes(".")) return orgDomain(d).split(".")[0].replace(/[^a-z0-9-]/g, "");
  return s.replace(/[^a-z0-9]/g, "");
}

type Idea = { domain: string; kind: "prefix" | "suffix" | "tld"; hyphen: boolean; len: number };

export default function ColdEmailDomainGenerator({ t, c }: ToolProps) {
  const [input, setInput] = useState("acme.com");
  const [prefixes, setPrefixes] = useState<string[]>(DEF_P);
  const [suffixes, setSuffixes] = useState<string[]>(DEF_S);
  const [tlds, setTlds] = useState<string[]>(DEF_T);
  const [hyphen, setHyphen] = useState(false);
  const [maxLen, setMaxLen] = useState<number | null>(20);
  const [sort, setSort] = useState<"pattern" | "length">("pattern");
  const [status, setStatus] = useState<Record<string, Rdap>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);

  const brand = brandOf(input);
  const ideas = useMemo(() => {
    if (!brand) return [];
    const own = normalizeDomain(input);
    const out: Idea[] = [];
    const add = (label: string, kind: Idea["kind"], h: boolean) => {
      for (const tld of tlds) {
        const domain = `${label}.${tld}`;
        if (domain === own || out.some((x) => x.domain === domain)) continue;
        if (label.length > (maxLen ?? 63)) continue;
        out.push({ domain, kind, hyphen: h, len: label.length });
      }
    };
    add(brand, "tld", false);
    for (const p of prefixes) {
      add(`${p}${brand}`, "prefix", false);
      if (hyphen) add(`${p}-${brand}`, "prefix", true);
    }
    for (const s of suffixes) {
      add(`${brand}${s}`, "suffix", false);
      if (hyphen) add(`${brand}-${s}`, "suffix", true);
    }
    return sort === "length" ? [...out].sort((a, b) => a.len - b.len || a.domain.localeCompare(b.domain)) : out;
  }, [brand, input, prefixes, suffixes, tlds, hyphen, maxLen, sort]);

  async function checkAll() {
    const todo = ideas.map((i) => i.domain).filter((d) => !status[d]).slice(0, CHECK_MAX);
    if (!todo.length) return;
    setBusy(true);
    setDone(0);
    try {
      await pool(todo, 3, async (d) => {
        const r = await rdap(d);
        setStatus((s) => ({ ...s, [d]: r }));
        return r;
      }, setDone);
    } finally {
      setBusy(false);
    }
  }

  const badge = (d: string) => {
    const r = status[d];
    if (!r) return <span className="text-xs text-text-tertiary">-</span>;
    const map: Record<Rdap["state"], [Level, string]> = { available: ["ok", t.available], registered: ["bad", t.taken], unsupported: ["none", t.unsupported], error: ["none", t.failed], limited: ["warn", t.limited] };
    const [lv, label] = map[r.state];
    return <LevelBadge level={lv}>{label}</LevelBadge>;
  };
  const toggle = (list: string[], set: (v: string[]) => void, v: string) => (on: boolean) => set(on ? [...list, v] : list.filter((x) => x !== v));
  const note = (i: Idea) => [i.hyphen && t.nHyphen, i.len > 15 && t.nLong, /(.)\1/.test(i.domain.split(".")[0].replace(/-/g, "")) && t.nDouble].filter(Boolean).join(", ");
  const csv = toCsv([[t.domain, t.pattern, t.length, t.availability, t.notes], ...ideas.map((i) => [i.domain, t[`k_${i.kind}`], i.len, status[i.domain] ? status[i.domain].state : "", note(i)])]);
  const available = ideas.filter((i) => status[i.domain]?.state === "available").map((i) => i.domain);

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.brand} className="w-full sm:w-64" hint={brand ? fmt(t.brandHint, { b: brand }) : undefined}>
          <Input value={input} onChange={(e) => setInput(e.target.value)} dir="ltr" placeholder="acme.com" aria-label={t.brand} />
        </Field>
        <div className="min-w-0">
          <span className="label">{t.tlds}</span>
          <div className="flex flex-wrap gap-x-4">
            {TLDS.map((x) => (
              <Check key={x} v={tlds.includes(x)} set={toggle(tlds, setTlds, x)} label={`.${x}`} />
            ))}
          </div>
        </div>
        <MoreOptions c={c} className="w-full">
          <div className="w-full">
            <span className="label">{t.prefixes}</span>
            <div className="flex flex-wrap gap-x-4">
              {PREFIXES.map((x) => (
                <Check key={x} v={prefixes.includes(x)} set={toggle(prefixes, setPrefixes, x)} label={x} />
              ))}
            </div>
          </div>
          <div className="w-full">
            <span className="label">{t.suffixes}</span>
            <div className="flex flex-wrap gap-x-4">
              {SUFFIXES.map((x) => (
                <Check key={x} v={suffixes.includes(x)} set={toggle(suffixes, setSuffixes, x)} label={x} />
              ))}
            </div>
          </div>
          <Check v={hyphen} set={setHyphen} label={t.hyphen} />
          <NumberField className="w-full sm:w-40" label={t.maxLen} value={maxLen} onChange={setMaxLen} min={3} max={63} />
        </MoreOptions>
      </Controls>

      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="text-sm font-semibold text-text-primary">{fmt(t.count, { n: ideas.length })}</h3>
            <Segmented
              label={t.sort}
              value={sort}
              onChange={setSort}
              options={[
                { value: "pattern", label: t.byPattern },
                { value: "length", label: t.byLength },
              ]}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={checkAll} isLoading={busy} disabled={!ideas.length} className="gap-1.5">
              <Globe size={15} aria-hidden="true" />
              {fmt(t.checkAvail, { n: Math.min(CHECK_MAX, ideas.filter((i) => !status[i.domain]).length) })}
            </Button>
            <CopyButton text={ideas.map((i) => i.domain).join("\n")} c={c} />
            <DownloadButton data={csv} filename={`${brand || "domains"}-sending-domains.csv`} type="text/csv" c={c} label="CSV" />
          </div>
        </div>
        {busy && <p className="text-xs text-text-tertiary" aria-live="polite">{fmt(t.progress, { n: done })}</p>}
        {available.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-text-primary">{fmt(t.availCount, { n: available.length })}</span>
            <CopyButton text={available.join("\n")} c={c} />
          </div>
        )}
        <Table
          className="max-h-[32rem]"
          head={[t.domain, t.pattern, t.length, t.availability, t.notes]}
          rows={ideas.map((i) => [
            <span key="d" dir="ltr" className="font-mono text-[13px]">{i.domain}</span>,
            t[`k_${i.kind}`],
            i.len,
            badge(i.domain),
            <span key="n" className="text-xs text-text-tertiary">{note(i)}</span>,
          ])}
        />
      </Panel>
      <NetNote>{t.net}</NetNote>
      <Panel className="space-y-1.5">
        <h3 className="text-sm font-semibold text-text-primary">{t.tipsTitle}</h3>
        <ul className="list-disc space-y-1 ps-5 text-sm text-text-secondary">
          <li>{t.tip1}</li>
          <li>{t.tip2}</li>
          <li>{t.tip3}</li>
          <li>{t.tip4}</li>
        </ul>
      </Panel>
    </div>
  );
}

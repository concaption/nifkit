"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Check, Controls, DownloadButton, Field, MoreOptions, Panel, fmt, type ToolProps } from "./kit";
import { toCsv } from "./csv";
import { CheckList, RecordBox, Table, type Level } from "./_outreach/ui";
import { quotedTxt } from "./_outreach/records";

type Pol = "none" | "quarantine" | "reject";

const splitList = (s: string) => s.split(/[\s,;]+/).map((x) => x.trim().replace(/^mailto:/i, "")).filter(Boolean);
const EMAIL = /^[^\s@]+@([a-z0-9-]+\.)+[a-z]{2,}$/i;

function build(o: { p: Pol; sp: Pol | ""; pct: number; rua: string[]; ruf: string[]; adkim: string; aspf: string; fo: string[]; ri: number; np: Pol | "" }) {
  const parts = ["v=DMARC1", `p=${o.p}`];
  if (o.sp) parts.push(`sp=${o.sp}`);
  if (o.np) parts.push(`np=${o.np}`);
  if (o.pct !== 100) parts.push(`pct=${o.pct}`);
  if (o.rua.length) parts.push(`rua=${o.rua.map((e) => `mailto:${e}`).join(",")}`);
  if (o.ruf.length) parts.push(`ruf=${o.ruf.map((e) => `mailto:${e}`).join(",")}`);
  if (o.ruf.length && o.fo.length && o.fo.join(":") !== "0") parts.push(`fo=${o.fo.join(":")}`);
  if (o.adkim === "s") parts.push("adkim=s");
  if (o.aspf === "s") parts.push("aspf=s");
  if (o.ri !== 86400) parts.push(`ri=${o.ri}`);
  return parts.join("; ");
}

export default function DmarcRecordGenerator({ t, c }: ToolProps) {
  const [domain, setDomain] = useState("example.com");
  const [p, setP] = useState<Pol>("none");
  const [sp, setSp] = useState<Pol | "">("");
  const [np, setNp] = useState<Pol | "">("");
  const [pct, setPct] = useState(100);
  const [rua, setRua] = useState("dmarc-reports@example.com");
  const [ruf, setRuf] = useState("");
  const [adkim, setAdkim] = useState("r");
  const [aspf, setAspf] = useState("r");
  const [fo, setFo] = useState<string[]>(["1"]);
  const [ri, setRi] = useState(86400);
  const [weeks, setWeeks] = useState(2);

  const d = domain.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "") || "example.com";
  const ruaList = splitList(rua);
  const rufList = splitList(ruf);
  const record = build({ p, sp, np, pct, rua: ruaList, ruf: rufList, adkim, aspf, fo, ri });
  const polOpts = [
    { value: "none", label: t.none },
    { value: "quarantine", label: t.quarantine },
    { value: "reject", label: t.reject },
  ];

  const checks: { level: Level; text: string }[] = [];
  const badMail = [...ruaList, ...rufList].filter((e) => !EMAIL.test(e));
  if (badMail.length) checks.push({ level: "bad", text: fmt(t.badEmail, { list: badMail.join(", ") }) });
  if (!ruaList.length) checks.push({ level: "warn", text: t.noRua });
  const external = [...new Set([...ruaList, ...rufList].filter((e) => EMAIL.test(e)).map((e) => e.split("@")[1].toLowerCase()))].filter((x) => x !== d && !x.endsWith(`.${d}`) && !d.endsWith(`.${x}`));
  for (const x of external) checks.push({ level: "info", text: fmt(t.external, { host: `${d}._report._dmarc.${x}`, dom: x }) });
  if (p === "none") checks.push({ level: "info", text: t.noneNote });
  if (p !== "none" && pct < 100) checks.push({ level: "info", text: t.pctNote });
  if (p === "reject" && pct === 100) checks.push({ level: "ok", text: t.rejectOk });
  if (p === "quarantine" || p === "reject") checks.push({ level: "ok", text: t.bimiOk });
  if (rufList.length) checks.push({ level: "info", text: t.rufNote });
  if (adkim === "s" || aspf === "s") checks.push({ level: "warn", text: t.strictNote });
  checks.push({ level: "ok", text: t.bulkOk });

  const plan = useMemo(() => {
    const stages: { pol: Pol; pct: number; key: string }[] = [
      { pol: "none", pct: 100, key: "stageMonitor" },
      { pol: "quarantine", pct: 25, key: "stageQ" },
      { pol: "quarantine", pct: 50, key: "stageQ" },
      { pol: "quarantine", pct: 100, key: "stageQ" },
      { pol: "reject", pct: 25, key: "stageR" },
      { pol: "reject", pct: 50, key: "stageR" },
      { pol: "reject", pct: 100, key: "stageR" },
    ];
    return stages.map((s, i) => {
      const len = i === 0 ? weeks * 2 : weeks;
      const start = i === 0 ? 1 : stages.slice(0, i).reduce((a, _, j) => a + (j === 0 ? weeks * 2 : weeks), 1);
      return {
        ...s,
        weeks: `${start}${len > 1 ? `-${start + len - 1}` : ""}`,
        record: build({ p: s.pol, sp, np, pct: s.pct, rua: ruaList, ruf: rufList, adkim, aspf, fo, ri }),
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weeks, sp, np, rua, ruf, adkim, aspf, fo, ri]);

  const csv = toCsv([[t.week, t.policy, "pct", t.whatToDo, t.value], ...plan.map((s) => [s.weeks, s.pol, s.pct, t[s.key], s.record])]);

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.domain} className="w-full sm:w-56">
          <Input value={domain} onChange={(e) => setDomain(e.target.value)} dir="ltr" aria-label={t.domain} />
        </Field>
        <div className="w-full sm:w-48">
          <Select label={t.policy} value={p} onChange={(v) => setP(v as Pol)} options={polOpts} />
        </div>
        <div className="w-full sm:w-56">
          <Slider label={t.pct} thumbLabel={t.pct} value={pct} onChange={setPct} min={1} max={100} step={1} showValue formatValue={(v: number) => `${v}%`} />
        </div>
        <Field label={t.rua} className="w-full lg:flex-1" hint={t.ruaHint}>
          <Input value={rua} onChange={(e) => setRua(e.target.value)} dir="ltr" aria-label={t.rua} placeholder="dmarc@example.com" />
        </Field>
        <MoreOptions c={c} className="w-full">
          <div className="w-full sm:w-48">
            <Select label={t.sp} value={sp} onChange={(v) => setSp(v as Pol | "")} options={[{ value: "", label: t.inherit }, ...polOpts]} />
          </div>
          <div className="w-full sm:w-48">
            <Select label={t.np} value={np} onChange={(v) => setNp(v as Pol | "")} options={[{ value: "", label: t.inherit }, ...polOpts]} />
          </div>
          <div className="w-full sm:w-44">
            <Select label={t.adkim} value={adkim} onChange={setAdkim} options={[{ value: "r", label: t.relaxed }, { value: "s", label: t.strict }]} />
          </div>
          <div className="w-full sm:w-44">
            <Select label={t.aspf} value={aspf} onChange={setAspf} options={[{ value: "r", label: t.relaxed }, { value: "s", label: t.strict }]} />
          </div>
          <div className="w-full sm:w-48">
            <Select
              label={t.ri}
              value={String(ri)}
              onChange={(v) => setRi(Number(v))}
              options={[
                { value: "3600", label: t.hourly },
                { value: "86400", label: t.daily },
                { value: "604800", label: t.weekly },
              ]}
            />
          </div>
          <Field label={t.ruf} className="w-full lg:flex-1" hint={t.rufHint}>
            <Input value={ruf} onChange={(e) => setRuf(e.target.value)} dir="ltr" aria-label={t.ruf} placeholder="forensics@example.com" />
          </Field>
          <div className="w-full">
            <span className="label">{t.fo}</span>
            <div className="flex flex-wrap gap-x-5">
              {(["0", "1", "d", "s"] as const).map((k) => (
                <Check key={k} v={fo.includes(k)} disabled={!rufList.length} set={(on) => setFo((s) => (on ? [...s, k] : s.filter((x) => x !== k)))} label={t[`fo${k}`]} />
              ))}
            </div>
          </div>
        </MoreOptions>
      </Controls>

      <div className="grid gap-4 lg:grid-cols-2">
        <RecordBox c={c} type="TXT" host={`_dmarc.${d}`} value={record} hostLabel={t.host} valueLabel={t.value} note={t.hostNote} />
        <Panel className="space-y-3">
          <h3 className="text-sm font-semibold text-text-primary">{t.checks}</h3>
          <CheckList items={checks} />
          {record.length > 255 && <p className="font-mono text-xs text-text-tertiary" dir="ltr">{quotedTxt(record)}</p>}
        </Panel>
      </div>

      <Panel className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-text-primary">{t.planTitle}</h3>
            <p className="text-xs text-text-tertiary">{t.planNote}</p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-44">
              <Select
                label={t.stageLen}
                value={String(weeks)}
                onChange={(v) => setWeeks(Number(v))}
                options={[1, 2, 3, 4].map((n) => ({ value: String(n), label: fmt(n === 1 ? t.week1 : t.weekN, { n }) }))}
              />
            </div>
            <DownloadButton data={csv} filename={`dmarc-rollout-${d}.csv`} type="text/csv" c={c} label="CSV" />
          </div>
        </div>
        <Table
          head={[t.week, t.policy, "pct", t.whatToDo, t.value]}
          rows={plan.map((s) => [
            s.weeks,
            t[s.pol],
            `${s.pct}%`,
            <span key="w" className="block max-w-xs whitespace-normal text-text-secondary">{t[s.key]}</span>,
            <code key="r" dir="ltr" className="font-mono text-xs">{s.record}</code>,
          ])}
        />
      </Panel>
    </div>
  );
}

"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { Controls, DownloadButton, Field, Output, Panel, Segmented, fmt, type ToolProps } from "./kit";
import { CheckList, RecordBox, type Level } from "./_outreach/ui";

const PRESETS: Record<string, string[]> = {
  google: ["aspmx.l.google.com", "*.aspmx.l.google.com", "smtp.google.com"],
  microsoft: ["*.mail.protection.outlook.com"],
  zoho: ["mx.zoho.com", "mx2.zoho.com", "mx3.zoho.com"],
  zohoeu: ["mx.zoho.eu", "mx2.zoho.eu", "mx3.zoho.eu"],
  fastmail: ["in1-smtp.messagingengine.com", "in2-smtp.messagingengine.com"],
  proton: ["mail.protonmail.ch", "mailsec.protonmail.ch"],
};

const stamp = () => new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);

export default function MtaStsGenerator({ t, c }: ToolProps) {
  const [domain, setDomain] = useState("example.com");
  const [mx, setMx] = useState(PRESETS.google.join("\n"));
  const [mode, setMode] = useState<"testing" | "enforce" | "none">("testing");
  const [maxAge, setMaxAge] = useState("604800");
  const [id, setId] = useState(stamp);
  const [rua, setRua] = useState("tls-reports@example.com");

  const d = domain.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "") || "example.com";
  const hosts = [...new Set(mx.split(/[\s,]+/).map((x) => x.trim().toLowerCase().replace(/\.$/, "")).filter(Boolean))];
  const bad = hosts.filter((h) => !/^(\*\.)?([a-z0-9-]+\.)+[a-z]{2,}$/.test(h));
  const policy = ["version: STSv1", `mode: ${mode}`, ...hosts.map((h) => `mx: ${h}`), `max_age: ${maxAge}`].join("\r\n") + "\r\n";
  const ruaList = rua.split(/[\s,;]+/).filter(Boolean).map((x) => (/^(mailto:|https:)/i.test(x) ? x : `mailto:${x}`));
  const tlsrpt = `v=TLSRPTv1; rua=${ruaList.join(",")}`;

  const checks: { level: Level; text: string }[] = [];
  if (!hosts.length && mode !== "none") checks.push({ level: "bad", text: t.noMx });
  if (bad.length) checks.push({ level: "bad", text: fmt(t.badMx, { list: bad.join(", ") }) });
  if (hosts.some((h) => h.startsWith("*."))) checks.push({ level: "info", text: t.wildcard });
  if (mode === "testing") checks.push({ level: "info", text: t.testingNote });
  if (mode === "enforce") checks.push({ level: "warn", text: t.enforceNote });
  if (mode === "none") checks.push({ level: "info", text: t.noneNote });
  if (!/^[a-z0-9]{1,32}$/i.test(id)) checks.push({ level: "bad", text: t.badId });
  if (!ruaList.length) checks.push({ level: "warn", text: t.noRua });
  checks.push({ level: "info", text: t.idNote });

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.domain} className="w-full sm:w-52">
          <Input value={domain} onChange={(e) => setDomain(e.target.value)} dir="ltr" aria-label={t.domain} />
        </Field>
        <Segmented
          label={t.mode}
          showLabel
          value={mode}
          onChange={setMode}
          options={[
            { value: "testing", label: t.testing },
            { value: "enforce", label: t.enforce },
            { value: "none", label: t.none },
          ]}
        />
        <div className="w-full sm:w-52">
          <Select
            label={t.maxAge}
            value={maxAge}
            onChange={setMaxAge}
            options={[
              { value: "86400", label: t.day1 },
              { value: "604800", label: t.week1 },
              { value: "1209600", label: t.week2 },
              { value: "2592000", label: t.days30 },
              { value: "31557600", label: t.year1 },
            ]}
          />
        </div>
        <Field label={t.id} className="w-full sm:w-52">
          <div className="flex gap-2">
            <Input value={id} onChange={(e) => setId(e.target.value)} dir="ltr" aria-label={t.id} />
            <Button type="button" variant="secondary" onClick={() => setId(stamp())}>
              {t.newId}
            </Button>
          </div>
        </Field>
      </Controls>

      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-text-primary">{t.presets}</span>
          {Object.keys(PRESETS).map((k) => (
            <Button key={k} type="button" size="sm" variant="secondary" onClick={() => setMx(PRESETS[k].join("\n"))}>
              {t[`p_${k}`]}
            </Button>
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Textarea label={t.mx} value={mx} onChange={(e) => setMx(e.target.value)} rows={5} dir="ltr" className="font-mono text-[13px]" />
          <Field label={t.rua} hint={t.ruaHint}>
            <Input value={rua} onChange={(e) => setRua(e.target.value)} dir="ltr" aria-label={t.rua} />
          </Field>
        </div>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="space-y-3">
          <Output label={fmt(t.policyFile, { url: `https://mta-sts.${d}/.well-known/mta-sts.txt` })} value={policy} c={c} rows={7} />
          <DownloadButton data={policy} filename="mta-sts.txt" c={c} variant="primary" />
          <p className="text-xs text-text-tertiary">{t.crlf}</p>
        </Panel>
        <Panel className="space-y-3">
          <h3 className="text-sm font-semibold text-text-primary">{t.checks}</h3>
          <CheckList items={checks} />
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <RecordBox c={c} type="TXT" host={`_mta-sts.${d}`} value={`v=STSv1; id=${id}`} hostLabel={t.host} valueLabel={t.value} />
        <RecordBox c={c} type="TXT" host={`_smtp._tls.${d}`} value={tlsrpt} hostLabel={t.host} valueLabel={t.value} note={t.tlsrptNote} />
      </div>

      <Panel className="space-y-2">
        <h3 className="text-sm font-semibold text-text-primary">{t.hostTitle}</h3>
        <ol className="list-decimal space-y-1 ps-5 text-sm text-text-secondary">
          <li>{fmt(t.host1, { host: `mta-sts.${d}` })}</li>
          <li>{t.host2}</li>
          <li>{t.host3}</li>
          <li>{t.host4}</li>
        </ol>
      </Panel>
    </div>
  );
}

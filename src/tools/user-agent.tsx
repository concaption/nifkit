"use client";
import { useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { PaneHeader, Stat, Stats, type ToolProps } from "./kit";
import { SAMPLE_UAS, parseUA } from "./_developer/ua";
import { KV } from "./_developer/ui";

type Hints = { brands?: { brand: string; version: string }[]; platform?: string; platformVersion?: string; model?: string; architecture?: string; bitness?: string; mobile?: boolean; fullVersionList?: { brand: string; version: string }[] };

export default function UserAgent({ t, c }: ToolProps) {
  const [ua, setUa] = useState("");
  const [mine, setMine] = useState("");
  const [hints, setHints] = useState<Hints | null>(null);
  useEffect(() => {
    setUa(navigator.userAgent);
    setMine(navigator.userAgent);
    const uad = (navigator as unknown as { userAgentData?: { getHighEntropyValues: (k: string[]) => Promise<Hints> } }).userAgentData;
    uad
      ?.getHighEntropyValues(["platform", "platformVersion", "model", "architecture", "bitness", "fullVersionList"])
      .then(setHints)
      .catch(() => {});
  }, []);
  const r = useMemo(() => parseUA(ua), [ua]);
  const dash = (s: string) => s || "-";

  return (
    <div className="space-y-4">
      <div>
        <PaneHeader label={t.uaLabel} htmlFor="ua-in">
          <Button type="button" size="sm" variant="ghost" disabled={ua === mine} onClick={() => setUa(mine)}>
            {t.useMine}
          </Button>
          <Button type="button" size="sm" variant="ghost" disabled={!ua} onClick={() => setUa("")}>
            {c.clear}
          </Button>
        </PaneHeader>
        <textarea id="ua-in" className="code-field min-h-24" value={ua} onChange={(e) => setUa(e.target.value)} spellCheck={false} dir="ltr" placeholder="Mozilla/5.0 ..." />
      </div>
      <Select label={t.examples} containerClassName="w-full sm:w-80" value="" placeholder={t.pickExample} onChange={setUa} options={SAMPLE_UAS.map(([l, v]) => ({ value: v, label: l }))} />
      {ua.trim() && (
        <>
          <Stats>
            <Stat label={t.browser} value={<span className="text-base">{dash(r.browser)}</span>} hint={r.browserVersion} />
            <Stat label={t.os} value={<span className="text-base">{dash(r.os)}</span>} hint={r.osVersion} />
            <Stat label={t.device} value={<span className="text-base">{t[`dev_${r.device}`]}</span>} hint={[r.vendor, r.model].filter(Boolean).join(" ")} />
            <Stat label={t.engine} value={<span className="text-base">{dash(r.engine)}</span>} hint={r.engineVersion} />
          </Stats>
          <div className="panel">
            <KV
              rows={[
                [t.browser, `${dash(r.browser)} ${r.browserVersion}`],
                [t.engine, `${dash(r.engine)} ${r.engineVersion}`],
                [t.os, `${dash(r.os)} ${r.osVersion}`],
                [t.device, t[`dev_${r.device}`]],
                [t.vendor, dash(r.vendor)],
                [t.model, dash(r.model)],
                [t.cpu, dash(r.cpu)],
                [t.bot, r.bot ? <Badge key="b" variant="warning">{r.bot}</Badge> : t.no],
              ]}
            />
          </div>
        </>
      )}
      {hints && ua === mine && (
        <div className="panel space-y-2">
          <h3 className="text-sm font-medium text-text-primary">{t.clientHints}</h3>
          <p className="text-xs text-text-tertiary">{t.clientHintsNote}</p>
          <KV
            rows={[
              [t.brands, (hints.fullVersionList ?? hints.brands ?? []).filter((b) => !/Not.?A.?Brand/i.test(b.brand)).map((b) => `${b.brand} ${b.version}`).join(", ") || "-"],
              [t.platform, `${hints.platform ?? ""} ${hints.platformVersion ?? ""}`.trim() || "-"],
              [t.cpu, `${hints.architecture ?? ""} ${hints.bitness ? hints.bitness + "-bit" : ""}`.trim() || "-"],
              [t.model, hints.model || "-"],
            ]}
          />
        </div>
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}

"use client";
import { useMemo, useState } from "react";
import { Check, Controls, Field, MoreOptions, Panel, Segmented, TextInput, fmt, fmtCount, useUrlState, type ToolProps } from "./kit";
import { apache, caddy, nginx, parseRules, redirectsFile, vercel, type Options, type Status } from "./_tk-seo/redirects";
import { CheckRow, CodeOut } from "./_tk-seo/ui";

const SAMPLE = `https://example.com/about-us /about
/old-pricing /pricing
/pricing-2023 /old-pricing
/blog/* /articles/*
/shop/* https://shop.example.com/
/product.php?id=42 /products/blue-mug`;

const FORMATS = ["apache", "nginx", "caddy", "vercel", "netlify", "cloudflare"] as const;
type Format = (typeof FORMATS)[number];

export default function RedirectGenerator({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const [status, setStatus] = useState<Status>(301);
  const [format, setFormat] = useState<Format>("apache");
  const [keepQuery, setKeepQuery] = useState(true);
  const [slash, setSlash] = useState(true);
  const [nocase, setNocase] = useState(false);
  const [flatten, setFlatten] = useState(true);
  useUrlState({
    to: { value: format, set: (v) => FORMATS.includes(v as Format) && setFormat(v as Format), default: "apache" },
    code: { value: status, set: (v) => [301, 302, 307, 308].includes(v) && setStatus(v as Status), default: 301 },
  });

  const o: Options = { status, keepQuery, slash, nocase, flatten };
  const parsed = useMemo(() => parseRules(text, flatten), [text, flatten]);
  const tabs = useMemo(() => {
    const r = parsed.rules;
    return [
      { id: "apache", label: "Apache .htaccess", code: apache(r, o), filename: ".htaccess" },
      { id: "nginx", label: "Nginx", code: nginx(r, o), filename: "redirects.conf" },
      { id: "caddy", label: "Caddy", code: caddy(r, o), filename: "Caddyfile" },
      { id: "vercel", label: "Vercel", code: vercel(r, o), filename: "vercel.json" },
      { id: "netlify", label: "Netlify", code: redirectsFile(r, o, "netlify"), filename: "_redirects" },
      { id: "cloudflare", label: "Cloudflare Pages", code: redirectsFile(r, o, "cloudflare"), filename: "_redirects" },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parsed, status, keepQuery, slash, nocase, flatten]);

  const notes: Record<Format, string> = {
    apache: t.noteApache,
    nginx: t.noteNginx,
    caddy: t.noteCaddy,
    vercel: t.noteVercel,
    netlify: t.noteNetlify,
    cloudflare: t.noteCloudflare,
  };
  const warnKinds = new Set(["chain", "duplicate", "self", "otherHost"]);

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.status}>
          <Segmented
            value={String(status)}
            onChange={(v) => setStatus(+v as Status)}
            label={t.status}
            options={[
              { value: "301", label: "301" },
              { value: "302", label: "302" },
              { value: "307", label: "307" },
              { value: "308", label: "308" },
            ]}
          />
        </Field>
        <p className="max-w-sm self-center text-xs text-text-tertiary">{t[`status${status}`]}</p>
      </Controls>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="min-w-0 space-y-4">
          <TextInput id="rd-in" value={text} set={setText} c={c} label={t.pairs} mono example={SAMPLE} accept=".txt,.csv,.tsv,text/*" placeholder={t.placeholder} />
          <p className="text-xs text-text-tertiary">{t.pairsHint}</p>
          <MoreOptions c={c}>
            <div className="grid gap-2">
              <Check label={t.keepQuery} v={keepQuery} set={setKeepQuery} />
              <Check label={t.slash} v={slash} set={setSlash} />
              <Check label={t.nocase} v={nocase} set={setNocase} />
              <Check label={t.flatten} v={flatten} set={setFlatten} />
            </div>
          </MoreOptions>
          <Panel aria-live="polite">
            <h2 className="text-sm font-medium text-text-primary">{fmtCount(t, "rulesCount", parsed.rules.length)}</h2>
            <ul className="divide-y divide-border">
              {parsed.issues.length === 0 && parsed.rules.length > 0 && <CheckRow level="pass" levelLabel={t.pass} title={t.noIssues} />}
              {parsed.issues.map((x, i) => (
                <CheckRow
                  key={i}
                  level={warnKinds.has(x.kind) ? "warn" : "fail"}
                  levelLabel={warnKinds.has(x.kind) ? t.warn : t.fail}
                  title={(x.line ? fmt(t.lineN, { n: x.line }) + " " : "") + (t[`issue_${x.kind}`] ?? x.kind) + (x.kind === "chain" && flatten ? " " + t.flattened : "")}
                  detail={<span dir="ltr">{x.detail}</span>}
                />
              ))}
            </ul>
          </Panel>
        </div>
        <Panel className="min-w-0 space-y-2">
          <CodeOut c={c} label={t.platform} tabs={tabs} value={format} onChange={(v) => setFormat(v as Format)} />
          <p className="text-xs text-text-tertiary">{notes[format]}</p>
        </Panel>
      </div>
    </div>
  );
}

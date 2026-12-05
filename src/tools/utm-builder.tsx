"use client";
import { useEffect, useState } from "react";
import { ExternalLink, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, CopyButton, ErrorText, Panel, type ToolProps } from "./kit";

const KEYS = ["source", "medium", "campaign", "term", "content", "id"] as const;
type Key = (typeof KEYS)[number];
const SOURCES = ["google", "facebook", "instagram", "linkedin", "twitter", "x", "tiktok", "youtube", "newsletter", "bing", "reddit", "pinterest", "partner"];
const MEDIUMS = ["cpc", "paid_social", "social", "email", "display", "affiliate", "referral", "organic", "video", "sms", "qr", "banner"];
const STORE = "toolkit.business.utm-history";

function build(base: string, vals: Record<Key, string>, lower: boolean, space: string) {
  const u = new URL(base.trim());
  for (const k of KEYS) u.searchParams.delete(`utm_${k}`);
  for (const k of KEYS) {
    let v = vals[k].trim();
    if (!v) continue;
    if (lower) v = v.toLowerCase();
    if (space !== "keep") v = v.replace(/\s+/g, space);
    u.searchParams.set(`utm_${k}`, v);
  }
  return u.toString();
}

export default function UtmBuilder({ t, c }: ToolProps) {
  const [url, setUrl] = useState("https://example.com/landing-page");
  const [vals, setVals] = useState<Record<Key, string>>({ source: "newsletter", medium: "email", campaign: "spring sale", term: "", content: "", id: "" });
  const [lower, setLower] = useState(true);
  const [space, setSpace] = useState("_");
  const [history, setHistory] = useState<string[]>([]);

  useEffect(() => {
    try {
      setHistory(JSON.parse(localStorage.getItem(STORE) || "[]"));
    } catch {
      /* ignore */
    }
  }, []);
  const saveHistory = (h: string[]) => {
    setHistory(h);
    try {
      localStorage.setItem(STORE, JSON.stringify(h));
    } catch {
      /* ignore */
    }
  };

  let out = "",
    err: string | null = null;
  const withScheme = /^[a-z][\w+.-]*:\/\//i.test(url.trim()) ? url : url.trim() ? `https://${url.trim()}` : "";
  if (withScheme) {
    try {
      if (!vals.source.trim() || !vals.medium.trim() || !vals.campaign.trim()) err = t.required;
      out = build(withScheme, vals, lower, space);
    } catch {
      err = t.badUrl;
      out = "";
    }
  }

  const readFromUrl = () => {
    try {
      const u = new URL(withScheme);
      const next = { ...vals };
      let found = false;
      for (const k of KEYS) {
        const v = u.searchParams.get(`utm_${k}`);
        if (v != null) {
          next[k] = v;
          found = true;
        }
        u.searchParams.delete(`utm_${k}`);
      }
      if (found) {
        setVals(next);
        setUrl(u.toString());
      }
    } catch {
      /* invalid URL: the error is shown already */
    }
  };

  const field = (k: Key) => (
    <Input
      key={k}
      label={t["f_" + k] + (k === "source" || k === "medium" || k === "campaign" ? " *" : "")}
      value={vals[k]}
      dir="auto"
      list={k === "source" ? "utm-sources" : k === "medium" ? "utm-mediums" : undefined}
      placeholder={t["p_" + k]}
      onChange={(e) => setVals((p) => ({ ...p, [k]: e.target.value }))}
    />
  );

  return (
    <div className="space-y-4">
      <Panel className="space-y-4">
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1">
            <Input label={t.url} value={url} dir="ltr" inputMode="url" placeholder="https://" onChange={(e) => setUrl(e.target.value)} />
          </div>
          <Button variant="secondary" onClick={readFromUrl} disabled={!/utm_/i.test(url)}>
            {t.readUtm}
          </Button>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{KEYS.map(field)}</div>
        <datalist id="utm-sources">
          {SOURCES.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
        <datalist id="utm-mediums">
          {MEDIUMS.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
        <div className="flex flex-wrap items-end gap-4 border-t border-border pt-4">
          <Check label={t.lowercase} v={lower} set={setLower} />
          <div className="w-56">
            <Select
              label={t.spaces}
              value={space}
              onChange={setSpace}
              options={[
                { value: "_", label: t.sp_underscore },
                { value: "-", label: t.sp_dash },
                { value: "keep", label: t.sp_keep },
              ]}
            />
          </div>
        </div>
      </Panel>
      <ErrorText msg={err} />
      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-medium text-text-primary">{t.result}</span>
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="ghost" className="gap-1.5" disabled={!out} onClick={() => window.open(out, "_blank", "noopener,noreferrer")}>
              <ExternalLink size={15} aria-hidden="true" />
              {t.open}
            </Button>
            <span onClickCapture={() => out && !err && saveHistory([out, ...history.filter((h) => h !== out)].slice(0, 20))}>
              <CopyButton text={out} c={c} variant="primary" />
            </span>
          </div>
        </div>
        <p className="break-all rounded-xl border border-border bg-surface-section p-3 font-mono text-[13px] leading-5 text-text-primary" dir="ltr">
          {out || <span className="text-text-tertiary">{t.empty}</span>}
        </p>
      </Panel>
      {history.length > 0 && (
        <Panel className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-text-primary">{t.history}</span>
            <Button size="sm" variant="ghost" onClick={() => saveHistory([])}>
              {c.clear}
            </Button>
          </div>
          <ul className="divide-y divide-border">
            {history.map((h) => (
              <li key={h} className="flex items-center gap-2 py-1.5">
                <span className="min-w-0 flex-1 truncate font-mono text-xs text-text-secondary" dir="ltr" title={h}>
                  {h}
                </span>
                <CopyButton text={h} c={c} variant="ghost" />
                <IconButton label={c.remove} size="sm" variant="danger" onClick={() => saveHistory(history.filter((x) => x !== h))}>
                  <Trash2 aria-hidden="true" />
                </IconButton>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}

"use client";
import { useMemo, useState } from "react";
import { Check, Controls, Field, Stat, Stats, type ToolProps } from "./kit";
import { TwoPane } from "./_developer-2/ui";

const GROUPS: Record<string, string[]> = {
  ads: ["gclid", "gclsrc", "gbraid", "wbraid", "dclid", "fbclid", "msclkid", "ttclid", "twclid", "li_fat_id", "yclid", "igshid", "epik", "sccid", "rdt_cid", "irclickid", "mibextid"],
  email: ["mc_cid", "mc_eid", "_hsenc", "_hsmi", "mkt_tok", "vero_id", "vero_conv", "oly_anon_id", "oly_enc_id", "ml_subscriber", "ml_subscriber_hash", "trk_contact", "trk_msg", "trk_module", "trk_sid"],
  analytics: ["_ga", "_gl", "_ke", "s_cid", "srsltid", "wickedid", "cmpid", "ito", "ncid", "spm"],
  share: ["si", "ref", "ref_src", "ref_url", "feature", "share", "sharer", "from", "src"],
};

export function cleanUrl(raw: string, remove: (k: string) => boolean, dropHash: boolean) {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return { url: raw, removed: [] as string[] };
  }
  const removed: string[] = [];
  for (const k of [...new Set(u.searchParams.keys())]) {
    if (remove(k)) {
      removed.push(k);
      u.searchParams.delete(k);
    }
  }
  if (dropHash && u.hash) u.hash = "";
  // Keep the original spelling when nothing changed (URL() may re-encode it).
  if (!removed.length && !(dropHash && raw.includes("#"))) return { url: raw, removed };
  return { url: u.href, removed };
}

const SAMPLE = "Check this out: https://shop.example.com/sale?id=42&utm_source=newsletter&utm_medium=email&utm_campaign=black_friday&fbclid=IwAR0abc\nhttps://example.org/blog/post?utm_source=twitter&gclid=Cj0KCQ#comments";

export default function UtmCleaner({ t, c }: ToolProps) {
  const [input, setInput] = useState(SAMPLE);
  const [groups, setGroups] = useState<Record<string, boolean>>({ ads: true, email: true, analytics: true, share: false });
  const [custom, setCustom] = useState("");
  const [hash, setHash] = useState(false);

  const res = useMemo(() => {
    const extra = new Set(custom.split(/[\s,]+/).map((x) => x.trim().toLowerCase()).filter(Boolean));
    const list = new Set(Object.entries(groups).filter(([, on]) => on).flatMap(([g]) => GROUPS[g]));
    const remove = (k: string) => {
      const l = k.toLowerCase();
      return l.startsWith("utm_") || list.has(l) || extra.has(l);
    };
    let urls = 0;
    let changed = 0;
    const removed = new Map<string, number>();
    const out = input.replace(/\bhttps?:\/\/[^\s<>"'`]+/gi, (m) => {
      const trail = m.match(/[.,;:!?)\]]+$/)?.[0] ?? "";
      const raw = trail ? m.slice(0, -trail.length) : m;
      urls++;
      const r = cleanUrl(raw, remove, hash);
      if (r.url !== raw) changed++;
      r.removed.forEach((k) => removed.set(k, (removed.get(k) ?? 0) + 1));
      return r.url + trail;
    });
    return { out, urls, changed, removed: [...removed.entries()].sort((a, b) => b[1] - a[1]) };
  }, [input, groups, custom, hash]);

  return (
    <TwoPane
      example={{ label: t.example, value: SAMPLE }}
      c={c}
      input={input}
      setInput={setInput}
      output={res.out}
      inputLabel={t.input}
      outputLabel={t.output}
      outName="clean-links.txt"
      placeholder={t.placeholder}
      controls={
        <>
          <div className="flex basis-full flex-wrap gap-x-5">
            <Check label={t.utm} v set={() => {}} disabled />
            {Object.keys(GROUPS).map((g) => (
              <Check key={g} label={t[g]} v={groups[g]} set={(v) => setGroups({ ...groups, [g]: v })} />
            ))}
            <Check label={t.hash} v={hash} set={setHash} />
          </div>
          <Field label={t.custom} className="min-w-[14rem] flex-1" hint={t.customHint}>
            <input className="field font-mono text-[13px]" dir="ltr" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="aff_id, partner" spellCheck={false} />
          </Field>
        </>
      }
      below={
        <div className="space-y-3">
          <Stats>
            <Stat label={t.links} value={res.urls} />
            <Stat label={t.cleaned} value={res.changed} />
            <Stat label={t.paramsRemoved} value={res.removed.reduce((n, [, k]) => n + k, 0)} />
          </Stats>
          {res.removed.length > 0 && (
            <div className="flex flex-wrap gap-1.5 font-mono text-xs" dir="ltr">
              {res.removed.map(([k, n]) => (
                <span key={k} className="rounded-md border border-border bg-surface-section px-2 py-0.5 text-text-secondary">
                  {k} {n > 1 ? `x${n}` : ""}
                </span>
              ))}
            </div>
          )}
        </div>
      }
    />
  );
}

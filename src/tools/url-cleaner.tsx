"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Check, CopyButton, DownloadButton, PaneHeader, fmt, type ToolProps } from "./kit";
import { Button } from "@/components/ui/Button";
import { cleanUrl } from "./_developer/url";

const URL_RE = /\bhttps?:\/\/[^\s<>"'`]+/gi;

export default function UrlCleaner({ t, c }: ToolProps) {
  const [input, setInput] = useState("https://shop.example.com/item/42?color=blue&utm_source=newsletter&utm_medium=email&fbclid=IwAR0abc\nhttps://www.google.com/url?q=https://example.org/page?gclid=xyz&sa=D");
  const [unwrap, setUnwrap] = useState(true);
  const [stripAll, setStripAll] = useState(false);
  const [stripHash, setStripHash] = useState(false);
  const [extra, setExtra] = useState("");
  const [keep, setKeep] = useState("");

  const { output, items } = useMemo(() => {
    const o = {
      unwrap,
      stripAll,
      stripHash,
      extra: extra.split(/[\s,]+/).filter(Boolean).map((x) => x.toLowerCase()),
      keep: keep.split(/[\s,]+/).filter(Boolean),
    };
    const items: { before: string; after: string; removed: string[]; unwrapped: boolean }[] = [];
    const output = input.replace(URL_RE, (m) => {
      // trailing punctuation is usually sentence text, not part of the link
      const trail = /[).,;:!?\]]+$/.exec(m)?.[0] ?? "";
      const raw = trail ? m.slice(0, -trail.length) : m;
      const r = cleanUrl(raw, o);
      if (!r) return m;
      items.push({ before: raw, after: r.url, removed: r.removed, unwrapped: r.unwrapped });
      return r.url + trail;
    });
    return { output, items };
  }, [input, unwrap, stripAll, stripHash, extra, keep]);

  const total = items.reduce((n, x) => n + x.removed.length, 0);
  return (
    <div className="space-y-4">
      <div className="panel space-y-4">
        <div className="flex flex-wrap gap-x-6">
          <Check label={t.unwrap} v={unwrap} set={setUnwrap} />
          <Check label={t.stripAll} v={stripAll} set={setStripAll} />
          <Check label={t.stripHash} v={stripHash} set={setStripHash} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label={t.extra} value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="ref, source" dir="ltr" />
          <Input label={t.keep} value={keep} onChange={(e) => setKeep(e.target.value)} placeholder="utm_campaign" dir="ltr" />
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={t.links}>
            <Button type="button" size="sm" variant="ghost" disabled={!input} onClick={() => setInput("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea className="code-field min-h-56" value={input} onChange={(e) => setInput(e.target.value)} placeholder={t.placeholder} spellCheck={false} dir="ltr" aria-label={t.links} />
        </div>
        <div className="min-w-0">
          <PaneHeader label={t.cleaned}>
            <DownloadButton data={output} filename="clean-links.txt" c={c} />
            <CopyButton text={output} c={c} variant="primary" />
          </PaneHeader>
          <textarea className="code-field min-h-56 bg-surface-section" value={output} readOnly spellCheck={false} dir="ltr" aria-label={t.cleaned} />
          <p className="mt-2 text-sm text-text-secondary">{fmt(t.summary, { links: items.length, params: total })}</p>
        </div>
      </div>
      {items.some((x) => x.removed.length || x.unwrapped) && (
        <div className="panel space-y-3">
          <h3 className="text-sm font-medium text-text-primary">{t.removedTitle}</h3>
          <ul className="space-y-3">
            {items
              .filter((x) => x.removed.length || x.unwrapped)
              .slice(0, 100)
              .map((x, i) => (
                <li key={i} className="min-w-0 space-y-1.5 border-b border-border pb-3 last:border-0 last:pb-0">
                  <div className="break-all font-mono text-[13px] text-text-primary" dir="ltr">
                    {x.after}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {x.unwrapped && <Badge variant="info">{t.unwrapped}</Badge>}
                    {x.removed.map((r, j) => (
                      <Badge key={j} variant="warning">
                        <span dir="ltr">{r}</span>
                      </Badge>
                    ))}
                  </div>
                </li>
              ))}
          </ul>
        </div>
      )}
    </div>
  );
}

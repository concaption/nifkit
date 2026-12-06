"use client";
// Link shortener on the user's own Bitly token: one or many URLs, title, custom domain, custom back-half (paid plans),
// recent links with clicks, CSV. Research and spec: memory/discovery/tool-research/link-shortener.md.
import { useRef, useState } from "react";
import { ExternalLink, Link2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { CopyButton, download, fmt, MoreOptions, type ToolProps } from "./kit";
import { clicks, customBackHalf, parseUrls, recentLinks, shorten, toCsv, whoami, type Bitlink } from "./_tk-byok/shorten";
import { byokErrorText, KeyGate, useKeyReady } from "./_tk-byok/ui";

type Row = { longUrl: string; link?: string; id?: string; error?: string; title?: string };
const MAX = 100;

export default function LinkShortener({ t, c }: ToolProps) {
  const key = useKeyReady("bitly");
  const [text, setText] = useState("https://nifkit.com/en");
  const [title, setTitle] = useState("");
  const [domain, setDomain] = useState("bit.ly");
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState<[number, number] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [kw, setKw] = useState("");
  const [kwMsg, setKwMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [recent, setRecent] = useState<(Omit<Bitlink, "clicks"> & { clicks?: number | null })[] | null>(null);
  const [rBusy, setRBusy] = useState(false);
  const group = useRef<string | null>(null);
  const parsed = parseUrls(text);

  async function getGroup() {
    if (!group.current) group.current = (await whoami()).group;
    return group.current;
  }

  async function run() {
    if (!key.ready || busy || !parsed.urls.length) return;
    const urls = parsed.urls.slice(0, MAX);
    setErr(null);
    setKwMsg(null);
    setRows(urls.map((longUrl) => ({ longUrl })));
    setBusy([0, urls.length]);
    let done = 0;
    let fatal: unknown = null;
    let gg: string | undefined;
    try {
      gg = await getGroup();
    } catch {
      /* group is optional; Bitly uses the default */
    }
    const queue = urls.map((u, i) => [u, i] as const);
    const worker = async () => {
      for (let item = queue.shift(); item && !fatal; item = queue.shift()) {
        const [u, i] = item;
        try {
          const b = await shorten(u, { domain, title: urls.length === 1 ? title : undefined, groupGuid: gg });
          setRows((r) => r.map((x, k) => (k === i ? { ...x, link: b.link, id: b.id, title: b.title } : x)));
        } catch (e) {
          const kind = (e as { kind?: string }).kind;
          if (kind === "badKey" || kind === "quota" || kind === "locked" || kind === "missing") fatal = e;
          setRows((r) => r.map((x, k) => (k === i ? { ...x, error: byokErrorText(e, c, "bitly", { quota: t.errQuota, other: t.errOther }) ?? t.errOther } : x)));
        }
        setBusy([++done, urls.length]);
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    if (fatal) setErr(byokErrorText(fatal, c, "bitly", { quota: t.errQuota }));
    setBusy(null);
  }

  async function setBackHalf() {
    const r = rows[0];
    if (!r?.id || !kw.trim()) return;
    setKwMsg(null);
    try {
      const link = await customBackHalf(r.id, kw, r.id.split("/")[0]);
      setRows([{ ...r, link }]);
      setKwMsg({ ok: true, text: fmt(t.kwDone, { link }) });
    } catch (e) {
      const m = (e as Error).message;
      setKwMsg({ ok: false, text: m === "invalid back-half" ? t.kwInvalid : /FORBIDDEN|UPGRADE/i.test(m) ? t.kwPaid : /ALREADY|CONFLICT|exists/i.test(m) ? t.kwTaken : (byokErrorText(e, c, "bitly") ?? t.errOther) });
    }
  }

  async function loadRecent() {
    setRBusy(true);
    setErr(null);
    try {
      const list = await recentLinks(await getGroup(), 25);
      setRecent(list);
    } catch (e) {
      setErr(byokErrorText(e, c, "bitly"));
    } finally {
      setRBusy(false);
    }
  }
  async function loadClicks(id: string) {
    const n = await clicks(id).catch(() => null);
    setRecent((r) => r?.map((x) => (x.id === id ? { ...x, clicks: n } : x)) ?? r);
  }

  const ok = rows.filter((r) => r.link);
  return (
    <div className="space-y-4">
      <KeyGate c={c} providers={["bitly"]} value="bitly" />
      <form
        className="panel space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          run();
        }}
      >
        <Textarea
          label={t.urls}
          rows={parsed.urls.length > 1 ? 6 : 2}
          dir="ltr"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t.urlsPh}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              run();
            }
          }}
        />
        <p className="text-xs text-text-tertiary">
          {fmt(t.count, { n: parsed.urls.length })}
          {parsed.urls.length > MAX && ` · ${fmt(t.tooMany, { max: MAX })}`}
          {parsed.bad.length > 0 && (
            <span className="text-semantic-error">
              {" "}
              · {fmt(t.skipped, { n: parsed.bad.length })} <span dir="ltr">{parsed.bad.slice(0, 3).join(", ")}</span>
            </span>
          )}
        </p>
        {parsed.urls.length <= 1 && <Input label={t.title} dir="auto" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t.titlePh} />}
        <MoreOptions c={c}>
          <Input label={t.domain} dir="ltr" value={domain} onChange={(e) => setDomain(e.target.value.trim())} placeholder="bit.ly" />
          <p className="mt-1 text-xs text-text-tertiary">{t.domainHint}</p>
        </MoreOptions>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="primary" className="gap-1.5" isLoading={!!busy} disabled={!key.ready || !parsed.urls.length || !!busy}>
            <Link2 size={15} aria-hidden="true" />
            {parsed.urls.length > 1 ? fmt(t.shortenN, { n: Math.min(MAX, parsed.urls.length) }) : t.shorten}
          </Button>
          {busy && <span className="text-xs text-text-tertiary">{fmt(t.progress, { i: busy[0], n: busy[1] })}</span>}
        </div>
        {err && (
          <p role="alert" className="text-sm text-semantic-error">
            {err}
          </p>
        )}
      </form>

      {rows.length > 0 && (
        <section className="panel space-y-3" aria-live="polite">
          <ul className="divide-y divide-border">
            {rows.map((r, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2 py-2">
                <div className="min-w-0 flex-1">
                  {r.link ? (
                    <a href={r.link} target="_blank" rel="noopener noreferrer" dir="ltr" className="font-mono text-sm font-semibold text-brand-primary hover:underline">
                      {r.link.replace(/^https?:\/\//, "")}
                    </a>
                  ) : (
                    <span className={`text-sm ${r.error ? "text-semantic-error" : "text-text-tertiary"}`}>{r.error ?? t.working}</span>
                  )}
                  <p className="truncate text-xs text-text-tertiary" dir="ltr" title={r.longUrl}>
                    {r.longUrl}
                  </p>
                </div>
                {r.link && <CopyButton text={r.link} c={c} />}
              </li>
            ))}
          </ul>
          {ok.length > 1 && (
            <div className="flex flex-wrap gap-2">
              <CopyButton text={ok.map((r) => r.link).join("\n")} c={c} label={t.copyAll} />
              <Button type="button" size="sm" variant="secondary" onClick={() => download(toCsv(rows), "short-links.csv", "text/csv;charset=utf-8")}>
                {t.csv}
              </Button>
            </div>
          )}
          {rows.length === 1 && rows[0].id && (
            <div className="flex flex-wrap items-end gap-2 border-t border-border pt-3">
              <div className="w-56">
                <Input label={t.kw} dir="ltr" value={kw} onChange={(e) => setKw(e.target.value)} placeholder="spring-sale" />
              </div>
              <Button type="button" size="sm" variant="secondary" disabled={!kw.trim()} onClick={setBackHalf}>
                {t.kwSet}
              </Button>
              <p className="w-full text-xs text-text-tertiary" dir="ltr">{fmt(t.kwHint, { domain: rows[0].id.split("/")[0] })}</p>
              {kwMsg && <p className={`w-full text-xs ${kwMsg.ok ? "text-semantic-success" : "text-semantic-error"}`}>{kwMsg.text}</p>}
            </div>
          )}
        </section>
      )}

      {key.ready && (
        <section className="space-y-2">
          <Button type="button" size="sm" variant="ghost" isLoading={rBusy} onClick={loadRecent}>
            {recent ? t.refresh : t.recent}
          </Button>
          {recent && (
            <ul className="panel divide-y divide-border">
              {!recent.length && <li className="py-2 text-sm text-text-tertiary">{t.noRecent}</li>}
              {recent.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-2 py-2">
                  <div className="min-w-0 flex-1">
                    <a href={r.link} target="_blank" rel="noopener noreferrer" dir="ltr" className="font-mono text-sm text-brand-primary hover:underline">
                      {r.link.replace(/^https?:\/\//, "")}
                    </a>
                    <p className="truncate text-xs text-text-tertiary" dir="auto" title={r.longUrl}>
                      {r.title || r.longUrl}
                    </p>
                  </div>
                  {r.clicks === undefined ? (
                    <Button type="button" size="sm" variant="ghost" onClick={() => loadClicks(r.id)}>
                      {t.clicks}
                    </Button>
                  ) : (
                    <span className="text-xs text-text-secondary tabular-nums">{r.clicks == null ? t.clicksNa : fmt(t.clicksN, { n: r.clicks })}</span>
                  )}
                  <CopyButton text={r.link} c={c} />
                </li>
              ))}
            </ul>
          )}
          <a href="https://app.bitly.com/" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs text-brand-primary hover:underline">
            <ExternalLink size={12} aria-hidden="true" />
            {t.openBitly}
          </a>
        </section>
      )}
      <p className="text-xs text-text-tertiary">{t.privacy}</p>
    </div>
  );
}

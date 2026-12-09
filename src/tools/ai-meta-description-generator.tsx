"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { CopyButton, ErrorText, Field, fmt, Panel, useUrlState, type ToolProps } from "./kit";
import { AiEngine, useAi } from "./_tk-ai/engine";
import { parseJsonReply } from "./_tk-ai/gemini";
import { RunBar, useCtrlEnter, useRunner } from "./_tk-ai/ui";
import { Candidate, LengthBadge, textPx, type Limit } from "./_tk-ai/write";

// Google truncates by pixel width: about 580 px for titles (20px Arial) and 920 px for descriptions (14px Arial) on desktop.
const TITLE_PX: Limit = { good: 560, max: 580, unit: "px" };
const DESC_PX: Limit = { good: 900, max: 920, unit: "px" };
const TITLE_CH: Limit = { good: 60, max: 65, unit: "chars" };
const DESC_CH: Limit = { good: 155, max: 160, unit: "chars" };
const TITLE_FONT = "20px Arial, sans-serif";
const DESC_FONT = "14px Arial, sans-serif";
type Pair = { title: string; description: string };
const SCHEMA = {
  type: "object",
  properties: { items: { type: "array", items: { type: "object", properties: { title: { type: "string" }, description: { type: "string" } }, required: ["title", "description"] } } },
  required: ["items"],
};
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

export default function AiMetaDescriptionGenerator({ t, c }: ToolProps) {
  const ai = useAi({ device: true });
  const run = useRunner(t);
  const [page, setPage] = useState(t.sample);
  const [keyword, setKeyword] = useState(t.sampleKw);
  const [brand, setBrand] = useState("");
  const [url, setUrl] = useState("https://example.com/blog/home-office-setup");
  const [items, setItems] = useState<Pair[]>([]);
  const [sel, setSel] = useState(0);
  useUrlState({ kw: { value: keyword, set: setKeyword, default: t.sampleKw, maxLen: 100 } });

  async function go() {
    if (!page.trim()) return;
    const r = await run.go((signal) =>
      ai.run({
        system: `You are an SEO copywriter. Write 5 different pairs of a page title (50 to 60 characters) and a meta description (130 to 155 characters) for the page the user describes. Titles: front-load the main keyword, specific and readable${brand.trim() ? `, end with " | ${brand.trim()}"` : ""}. Descriptions: say what the page offers and why to click, active voice, end with a soft call to action, no quotes. ${keyword.trim() ? `Main keyword: "${keyword.trim()}". Use it once in each title and description. ` : ""}Write in the language of the page. Reply in JSON.`,
        prompt: page.trim(),
        schema: SCHEMA,
        temperature: 0.8,
        signal,
      }),
    );
    if (r == null) return;
    try {
      setItems((parseJsonReply<{ items: Pair[] }>(r).items ?? []).filter((x) => x?.title && x?.description));
      setSel(0);
    } catch {
      run.setErr(t.gErrJson);
    }
  }
  const ref = useCtrlEnter(go);
  const m = useMemo(() => items.map((x) => ({ tp: textPx(x.title, TITLE_FONT), dp: textPx(x.description, DESC_FONT) })), [items]);
  const cur = items[sel];
  const tags = cur ? `<title>${esc(cur.title)}</title>\n<meta name="description" content="${esc(cur.description)}">` : "";
  let host = url;
  try {
    const u = new URL(url);
    host = u.host + u.pathname.replace(/\/$/, "").replace(/\//g, " › ");
  } catch {}

  return (
    <div className="space-y-4" ref={ref}>
      <AiEngine ai={ai} t={t} c={c} />
      <Field label={t.page} htmlFor="md-page" hint={t.pageHint}>
        <textarea id="md-page" className="field min-h-24 resize-y [field-sizing:content]" dir="auto" rows={4} value={page} onChange={(e) => setPage(e.target.value)} placeholder={t.pagePh} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Input label={t.keyword} value={keyword} onChange={(e) => setKeyword(e.target.value)} dir="auto" />
        <Input label={t.brand} value={brand} onChange={(e) => setBrand(e.target.value)} placeholder={t.brandPh} dir="auto" />
        <Input label={t.url} value={url} onChange={(e) => setUrl(e.target.value)} dir="ltr" />
      </div>
      <RunBar ai={ai} t={t} label={items.length ? t.again : t.generate} busy={run.busy} disabled={!page.trim()} onRun={go} onStop={run.stop} />
      <ErrorText msg={run.err} />
      {cur && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]" aria-live="polite">
          <div>
            <p className="mb-2 text-sm font-medium text-text-primary">{t.pick}</p>
            <ul className="space-y-2">
              {items.map((x, i) => (
                <Candidate
                  key={i}
                  c={c}
                  text={x.title}
                  sub={x.description}
                  copy={`${x.title}\n${x.description}`}
                  selected={i === sel}
                  onSelect={() => setSel(i)}
                  badges={
                    <>
                      <LengthBadge n={[...x.title].length} l={TITLE_CH} t={t} />
                      <LengthBadge n={m[i].tp} l={TITLE_PX} t={t} />
                      <LengthBadge n={[...x.description].length} l={DESC_CH} t={t} />
                      <LengthBadge n={m[i].dp} l={DESC_PX} t={t} />
                    </>
                  }
                />
              ))}
            </ul>
          </div>
          <div className="space-y-4 lg:sticky lg:top-20 self-start">
            <Panel>
              <p className="mb-2 text-xs font-medium text-text-tertiary">{t.preview}</p>
              <div className="rounded-xl bg-white p-3 text-start" style={{ fontFamily: "Arial, sans-serif" }} dir="auto">
                <p className="truncate text-[12px] text-[#4d5156]" dir="ltr">
                  {host}
                </p>
                <p className="max-w-[580px] truncate text-[20px] leading-[26px] text-[#1a0dab]">{cur.title}</p>
                <p className="line-clamp-2 max-w-[600px] text-[14px] leading-[22px] text-[#4d5156]">{cur.description}</p>
              </div>
              <p className="mt-2 text-xs text-text-tertiary">{t.previewNote}</p>
            </Panel>
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-text-primary">{t.tags}</span>
                <CopyButton text={tags} c={c} />
              </div>
              <pre dir="ltr" className="code-field overflow-auto whitespace-pre-wrap break-words text-start text-[13px]">
                {tags}
              </pre>
            </div>
            <p className="text-xs text-text-tertiary">{fmt(t.lenNote, { t: TITLE_PX.max, d: DESC_PX.max })}</p>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Check, CopyButton, DownloadButton, FileDrop, Segmented, Stat, Stats, baseName, fmt, type ToolProps } from "./kit";
import { detectLang, generate, type JsStyle, type Lang, type PyStyle } from "./_utilities-3/docgen";
import { CodeArea } from "./_utilities-3/ui";

const SAMPLES: Record<Lang, string> = {
  ts: `export async function fetchUser(id: string, options: { retries?: number } = {}): Promise<User> {
  if (!id) throw new TypeError("id is required");
  return api.get(\`/users/\${id}\`, options);
}

export const formatPrice = (amount: number, currency = "USD"): string =>
  new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount);

export class Cache<K, V> {
  constructor(private ttl = 60) {}

  get(key: K): V | undefined {
    return this.store.get(key);
  }
}`,
  js: `function slugify(text, separator = "-") {
  return text.toLowerCase().trim().replace(/[^a-z0-9]+/g, separator);
}

const debounce = (fn, wait = 200) => {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
};`,
  py: `def parse_config(path: str, *, strict: bool = False) -> dict:
    if not path:
        raise ValueError("path is required")
    with open(path) as f:
        return json.load(f)


class RateLimiter:
    def __init__(self, rate: int, per: float = 1.0):
        self.rate = rate

    async def acquire(self, tokens=1):
        return await self._wait(tokens)`,
};

const EXT: Record<Lang, string> = { ts: "ts", js: "js", py: "py" };

export default function JsdocGenerator({ t, c }: ToolProps) {
  const [src, setSrc] = useState(SAMPLES.ts);
  const [langSel, setLangSel] = useState<Lang | "auto">("auto");
  const [jsStyle, setJsStyle] = useState<JsStyle>("jsdoc");
  const [pyStyle, setPyStyle] = useState<PyStyle>("google");
  const [example, setExample] = useState(false);
  const [todo, setTodo] = useState(false);
  const [overwrite, setOverwrite] = useState(false);
  const [view, setView] = useState<"file" | "comments">("file");
  const [name, setName] = useState("source");

  const lang: Lang = langSel === "auto" ? detectLang(src) : langSel;
  const res = useMemo(() => (src.trim() ? generate(src, lang, { style: jsStyle, lang, example, todo }, { style: pyStyle, example }, overwrite) : null), [src, lang, jsStyle, pyStyle, example, todo, overwrite]);
  const out = res ? (view === "file" ? res.output : res.comments) : "";

  const onFiles = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    setSrc(await f.text());
    setName(baseName(f.name));
    const ext = f.name.split(".").pop()?.toLowerCase();
    setLangSel(ext === "py" ? "py" : ext === "ts" || ext === "tsx" || ext === "mts" ? "ts" : ext === "js" || ext === "jsx" || ext === "mjs" || ext === "cjs" ? "js" : "auto");
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Select
          label={t.language}
          value={langSel}
          onChange={(v) => setLangSel(v as Lang | "auto")}
          options={[
            { value: "auto", label: fmt(t.l_auto, { lang: t[`l_${detectLang(src)}`] }) },
            { value: "ts", label: t.l_ts },
            { value: "js", label: t.l_js },
            { value: "py", label: t.l_py },
          ]}
        />
        {lang === "py" ? (
          <Select
            label={t.style}
            value={pyStyle}
            onChange={(v) => setPyStyle(v as PyStyle)}
            options={[
              { value: "google", label: t.st_google },
              { value: "numpy", label: t.st_numpy },
              { value: "sphinx", label: t.st_sphinx },
            ]}
          />
        ) : (
          <Select
            label={t.style}
            value={jsStyle}
            onChange={(v) => setJsStyle(v as JsStyle)}
            options={[
              { value: "jsdoc", label: t.st_jsdoc },
              { value: "tsdoc", label: t.st_tsdoc },
            ]}
          />
        )}
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-1">
        <Check label={t.example} v={example} set={setExample} />
        {lang !== "py" && <Check label={t.todo} v={todo} set={setTodo} />}
        <Check label={t.overwrite} v={overwrite} set={setOverwrite} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <CodeArea
            id="jsdoc-src"
            label={t.source}
            value={src}
            onChange={setSrc}
            rows={18}
            placeholder={t.placeholder}
            actions={
              <>
                <Button size="sm" variant="ghost" onClick={() => setSrc(SAMPLES[lang])}>
                  {t.sample}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setSrc("")}>
                  {c.clear}
                </Button>
              </>
            }
          />
          <FileDrop c={c} compact accept=".js,.jsx,.mjs,.cjs,.ts,.tsx,.mts,.py" onFiles={onFiles} hint={t.dropHint} />
        </div>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Segmented
              label={t.view}
              value={view}
              onChange={setView}
              options={[
                { value: "file", label: t.v_file },
                { value: "comments", label: t.v_comments },
              ]}
            />
            <div className="flex gap-2">
              <CopyButton c={c} text={out} />
              <DownloadButton c={c} data={res ? res.output : null} filename={`${name}.${EXT[lang]}`} />
            </div>
          </div>
          <pre dir="ltr" className="max-h-[32rem] min-h-48 overflow-auto whitespace-pre rounded-xl bg-surface-section p-3 text-start font-mono text-[13px] leading-[1.45] text-text-primary" aria-live="polite">
            {out || (res ? t.nothingFound : t.empty)}
          </pre>
          {res && (
            <Stats>
              <Stat label={t.found} value={String(res.found)} />
              <Stat label={t.added} value={String(res.added)} />
              <Stat label={t.skipped} value={String(res.skipped)} hint={res.skipped ? t.skippedHint : undefined} />
            </Stats>
          )}
          {res && res.items.length > 0 && (
            <ul className="flex flex-wrap gap-1.5" aria-label={t.found}>
              {res.items.map((it, i) => (
                <li key={i}>
                  <Badge variant={it.documented && !overwrite ? "default" : "brand"}>
                    <span dir="ltr">{it.name}</span>
                    <span className="ms-1 opacity-70">{fmt(t.atLine, { kind: t[`k_${it.kind}`], line: it.line })}</span>
                  </Badge>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-text-tertiary">{t.note}</p>
        </div>
      </div>
    </div>
  );
}

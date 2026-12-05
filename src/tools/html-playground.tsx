"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Play, RotateCcw } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Tabs } from "@/components/ui/Tabs";
import { Check, DownloadButton, Segmented, type ToolProps } from "./kit";
import { ConsolePane } from "./_developer-2/Console";
import { SANDBOX_CSP, consoleBridge, tabKey, type LogLine } from "./_developer-2/sandbox";

type Code = { html: string; css: string; js: string };
const KEY = "toolkit:html-playground";
const SAMPLE: Code = {
  html: `<main class="card">
  <h1>Hello, playground</h1>
  <p>Edit the HTML, CSS and JavaScript. The preview updates as you type.</p>
  <button id="cta">Click me</button>
  <p id="out"></p>
</main>`,
  css: `body {
  font-family: system-ui, sans-serif;
  display: grid;
  place-items: center;
  min-height: 100vh;
  margin: 0;
  background: #f4f4f5;
}
.card {
  background: white;
  padding: 2rem;
  border-radius: 16px;
  box-shadow: 0 4px 24px rgb(0 0 0 / 0.08);
  max-width: 28rem;
}
button {
  font: inherit;
  padding: 0.5rem 1rem;
  border-radius: 8px;
  border: 0;
  background: #f97316;
  color: white;
  cursor: pointer;
}`,
  js: `let clicks = 0;
document.getElementById("cta").addEventListener("click", () => {
  clicks++;
  document.getElementById("out").textContent = "Clicked " + clicks + " times";
  console.log("click", { clicks });
});`,
};

function build(code: Code, token: string | null) {
  const csp = `<meta http-equiv="Content-Security-Policy" content="${SANDBOX_CSP}">`;
  const bridge = token ? consoleBridge(token) : "";
  const js = code.js.replace(/<\/script/gi, "<\\/script");
  const css = code.css.replace(/<\/style/gi, "<\\/style");
  return `<!DOCTYPE html>\n<html>\n<head>\n<meta charset="utf-8">\n${token ? csp + "\n" : ""}<meta name="viewport" content="width=device-width, initial-scale=1">\n${bridge}\n<style>\n${css}\n</style>\n</head>\n<body>\n${code.html}\n<script>\n${js}\n</script>\n</body>\n</html>\n`;
}

export default function HtmlPlayground({ t }: ToolProps) {
  const [code, setCode] = useState<Code>(SAMPLE);
  const [tab, setTab] = useState<keyof Code>("html");
  const [auto, setAuto] = useState(true);
  const [layout, setLayout] = useState<"side" | "stack">("side");
  const [doc, setDoc] = useState("");
  const [lines, setLines] = useState<LogLine[]>([]);
  const frame = useRef<HTMLIFrameElement>(null);
  const token = useMemo(() => Math.random().toString(36).slice(2), []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(KEY);
      if (saved) setCode({ ...SAMPLE, ...JSON.parse(saved) });
    } catch {
      /* storage unavailable */
    }
  }, []);
  useEffect(() => {
    const id = setTimeout(() => {
      try {
        localStorage.setItem(KEY, JSON.stringify(code));
      } catch {
        /* storage unavailable */
      }
    }, 500);
    return () => clearTimeout(id);
  }, [code]);

  const run = useCallback(() => {
    setLines([]);
    setDoc(build(code, token));
  }, [code, token]);

  useEffect(() => {
    if (!auto) return;
    const id = setTimeout(run, 600);
    return () => clearTimeout(id);
  }, [auto, run]);

  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      const d = e.data as { __pg?: string; level?: LogLine["level"]; text?: string };
      if (d?.__pg !== token || typeof d.text !== "string") return;
      setLines((l) => [...l.slice(-499), { level: d.level ?? "log", text: d.text!.slice(0, 20000) }]);
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  }, [token]);

  const set = (v: string) => setCode({ ...code, [tab]: v });
  const label = { html: "HTML", css: "CSS", js: "JavaScript" }[tab];

  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-center gap-3">
        <Button type="button" className="gap-1.5" onClick={run}>
          <Play size={15} aria-hidden="true" />
          {t.run}
        </Button>
        <Check label={t.auto} v={auto} set={setAuto} />
        <Segmented label={t.layout} value={layout} onChange={setLayout} options={[{ value: "side", label: t.side }, { value: "stack", label: t.stack }]} />
        <div className="ms-auto flex gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="gap-1.5"
            onClick={() => {
              if (window.confirm(t.resetConfirm)) setCode(SAMPLE);
            }}
          >
            <RotateCcw size={15} aria-hidden="true" />
            {t.reset}
          </Button>
          <DownloadButton data={build(code, null)} filename="playground.html" type="text/html;charset=utf-8" c={{ download: t.downloadHtml }} />
        </div>
      </div>
      <div className={layout === "side" ? "grid gap-4 lg:grid-cols-2" : "space-y-4"}>
        <div className="panel min-w-0 space-y-3">
          <Tabs activeTab={tab} onChange={(x) => setTab(x as keyof Code)} tabs={[{ id: "html", label: "HTML" }, { id: "css", label: "CSS" }, { id: "js", label: "JavaScript" }]} />
          <textarea
            className="code-field min-h-[26rem]"
            dir="ltr"
            value={code[tab]}
            onChange={(e) => set(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                run();
                return;
              }
              tabKey(e, set);
            }}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            aria-label={label}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <div className="overflow-hidden rounded-2xl border border-border bg-white shadow-card">
            <iframe ref={frame} title={t.preview} srcDoc={doc} sandbox="allow-scripts allow-modals" className="block h-[24rem] w-full" />
          </div>
          <ConsolePane lines={lines} onClear={() => setLines([])} t={t} className="h-48" />
        </div>
      </div>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}

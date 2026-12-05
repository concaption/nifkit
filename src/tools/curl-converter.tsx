"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ErrorText, Field, PaneHeader, Segmented, fmt, type ToolProps } from "./kit";
import { CodeOut } from "./_developer-2/ui";
import { parseCurl, toAxios, toFetch, toGo, toHttpie, toPhp, toPython, type Req } from "./_developer-2/request";

type Target = "fetch" | "axios" | "python" | "go" | "php" | "httpie";
const EXT: Record<Target, string> = { fetch: "js", axios: "js", python: "py", go: "go", php: "php", httpie: "sh" };

const SAMPLE = `curl -X POST 'https://api.example.com/v1/orders?expand=items' \\
  -H 'Authorization: Bearer YOUR_TOKEN' \\
  -H 'Content-Type: application/json' \\
  --data-raw '{"sku":"A-100","quantity":2}'`;

function render(r: Req, target: Target) {
  switch (target) {
    case "fetch":
      return toFetch(r, { style: "await", response: "json", ts: false });
    case "axios":
      return toAxios(r, { style: "await", shape: "config", module: "esm" });
    case "python":
      return toPython(r);
    case "go":
      return toGo(r);
    case "php":
      return toPhp(r);
    case "httpie":
      return toHttpie(r, { https: false, follow: false, verify: true, print: "default", offline: false, multiline: true });
  }
}

export default function CurlConverter({ t, c }: ToolProps) {
  const [cmd, setCmd] = useState(SAMPLE);
  const [target, setTargetS] = useState<Target>("fetch");
  // Remember the language the user converts to.
  useEffect(() => {
    try {
      const v = localStorage.getItem("curl-converter:target") as Target | null;
      if (v && v in EXT) setTargetS(v);
    } catch {
      /* storage blocked */
    }
  }, []);
  const setTarget = (v: Target) => {
    setTargetS(v);
    try {
      localStorage.setItem("curl-converter:target", v);
    } catch {
      /* storage blocked */
    }
  };
  const res = useMemo(() => {
    if (!cmd.trim()) return null;
    try {
      return parseCurl(cmd);
    } catch (e) {
      const m = e instanceof Error ? e.message : "";
      return { error: m === "nocurl" ? t.noCurl : m === "nourl" ? t.noUrl : m === "quote" ? t.badQuote : t.invalid };
    }
  }, [cmd, t]);
  const code = res && "req" in res ? render(res.req, target) : "";
  return (
    <div className="space-y-4">
      <div className="panel">
        <PaneHeader label={t.curl} htmlFor="curl-in">
          {cmd ? (
            <Button type="button" size="sm" variant="ghost" onClick={() => setCmd("")}>
              {c.clear}
            </Button>
          ) : (
            <Button type="button" size="sm" variant="secondary" onClick={() => setCmd(SAMPLE)}>
              {t.example}
            </Button>
          )}
        </PaneHeader>
        <textarea id="curl-in" className="code-field min-h-36" dir="ltr" value={cmd} onChange={(e) => setCmd(e.target.value)} spellCheck={false} placeholder="curl https://example.com" />
        {res && "error" in res && <ErrorText msg={res.error} />}
        {res && "req" in res && (
          <p className="mt-2 break-all font-mono text-xs text-text-tertiary" dir="ltr">
            {res.req.method} {res.req.url}
          </p>
        )}
        {res && "req" in res && res.warnings.map((w) => <p key={w} className="mt-1 text-xs text-semantic-warning">{fmt(t.fileRef, { file: w.slice(5) })}</p>)}
      </div>
      <Field label={t.target}>
        <Segmented
          label={t.target}
          value={target}
          onChange={setTarget}
          options={[
            { value: "fetch", label: "fetch" },
            { value: "axios", label: "Axios" },
            { value: "python", label: "Python" },
            { value: "go", label: "Go" },
            { value: "php", label: "PHP" },
            { value: "httpie", label: "HTTPie" },
          ]}
        />
      </Field>
      <CodeOut code={code} c={c} label={t.code} filename={`request.${EXT[target]}`} />
    </div>
  );
}

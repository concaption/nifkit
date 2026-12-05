"use client";
import { useState } from "react";
import { Check, Field, Segmented, type ToolProps } from "./kit";
import { CodeOut, GenLayout, RequestForm } from "./_developer-2/ui";
import { defaultReq, toFetch, type FetchOpts } from "./_developer-2/request";

export default function FetchGenerator({ t, c }: ToolProps) {
  const [req, setReq] = useState(defaultReq);
  const [o, setO] = useState<FetchOpts>({ style: "await", response: "json", ts: false });
  return (
    <GenLayout
      form={
        <>
          <RequestForm req={req} set={setReq} t={t} />
          <div className="panel flex flex-wrap items-end gap-4">
            <Field label={t.style}>
              <Segmented label={t.style} value={o.style} onChange={(style) => setO({ ...o, style })} options={[{ value: "await", label: "async / await" }, { value: "then", label: ".then()" }]} />
            </Field>
            <Field label={t.response}>
              <Segmented label={t.response} value={o.response} onChange={(response) => setO({ ...o, response })} options={[{ value: "json", label: "JSON" }, { value: "text", label: t.text }, { value: "none", label: t.none }]} />
            </Field>
            <Check label="TypeScript" v={o.ts} set={(ts) => setO({ ...o, ts })} disabled={o.style !== "await"} />
          </div>
        </>
      }
      code={<CodeOut code={toFetch(req, o)} c={c} label={t.code} filename={o.ts ? "request.ts" : "request.js"} />}
    />
  );
}

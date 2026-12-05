"use client";
import { useState } from "react";
import { Field, Segmented, type ToolProps } from "./kit";
import { CodeOut, GenLayout, RequestForm } from "./_developer-2/ui";
import { defaultReq, toAxios, type AxiosOpts } from "./_developer-2/request";

export default function AxiosGenerator({ t, c }: ToolProps) {
  const [req, setReq] = useState(defaultReq);
  const [o, setO] = useState<AxiosOpts>({ style: "await", shape: "config", module: "esm" });
  return (
    <GenLayout
      form={
        <>
          <RequestForm req={req} set={setReq} t={t} />
          <div className="panel flex flex-wrap items-end gap-4">
            <Field label={t.style}>
              <Segmented label={t.style} value={o.style} onChange={(style) => setO({ ...o, style })} options={[{ value: "await", label: "async / await" }, { value: "then", label: ".then()" }]} />
            </Field>
            <Field label={t.shape}>
              <Segmented label={t.shape} value={o.shape} onChange={(shape) => setO({ ...o, shape })} options={[{ value: "config", label: "axios(config)" }, { value: "shorthand", label: "axios.post()" }]} />
            </Field>
            <Field label={t.module}>
              <Segmented label={t.module} value={o.module} onChange={(module) => setO({ ...o, module })} options={[{ value: "esm", label: "import" }, { value: "cjs", label: "require" }]} />
            </Field>
          </div>
        </>
      }
      code={<CodeOut code={toAxios(req, o)} c={c} label={t.code} filename="request.js" />}
    />
  );
}

"use client";
import { useState } from "react";
import { Check, Field, Segmented, type ToolProps } from "./kit";
import { CodeOut, GenLayout, RequestForm } from "./_developer-2/ui";
import { defaultReq, toHttpie, type HttpieOpts } from "./_developer-2/request";

export default function HttpieGenerator({ t, c }: ToolProps) {
  const [req, setReq] = useState(defaultReq);
  const [o, setO] = useState<HttpieOpts>({ https: false, follow: false, verify: true, print: "default", offline: false, multiline: false });
  const flag = (k: "https" | "follow" | "offline" | "multiline", label: string) => <Check label={label} v={o[k]} set={(v) => setO({ ...o, [k]: v })} />;
  return (
    <GenLayout
      form={
        <>
          <RequestForm req={req} set={setReq} t={t} />
          <div className="panel flex flex-wrap items-end gap-x-5 gap-y-3">
            <Field label={t.print}>
              <Segmented
                label={t.print}
                value={o.print}
                onChange={(print) => setO({ ...o, print })}
                options={[
                  { value: "default", label: t.printDefault },
                  { value: "hb", label: t.printResponse },
                  { value: "b", label: t.printBody },
                  { value: "HBhb", label: t.printAll },
                ]}
              />
            </Field>
            {flag("https", t.httpsCmd)}
            {flag("follow", t.follow)}
            <Check label={t.noVerify} v={!o.verify} set={(v) => setO({ ...o, verify: !v })} />
            {flag("offline", t.offline)}
            {flag("multiline", t.multiline)}
          </div>
          <p className="text-xs text-text-tertiary">{t.note}</p>
        </>
      }
      code={<CodeOut code={toHttpie(req, o)} c={c} label={t.command} filename="request.sh" />}
    />
  );
}

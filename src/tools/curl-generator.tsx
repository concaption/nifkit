"use client";
import { useState } from "react";
import { Check, type ToolProps } from "./kit";
import { CodeOut, GenLayout, RequestForm } from "./_developer-2/ui";
import { defaultReq, toCurl, type CurlOpts } from "./_developer-2/request";

export default function CurlGenerator({ t, c }: ToolProps) {
  const [req, setReq] = useState(defaultReq);
  const [o, setO] = useState<CurlOpts>({ multiline: true, long: false, follow: false, insecure: false, compressed: false, silent: false, include: false });
  const flag = (k: keyof CurlOpts, label: string) => <Check label={label} v={o[k]} set={(v) => setO({ ...o, [k]: v })} />;
  return (
    <GenLayout
      form={
        <>
          <RequestForm req={req} set={setReq} t={t} />
          <div className="panel flex flex-wrap gap-x-5">
            {flag("multiline", t.multiline)}
            {flag("long", t.longFlags)}
            {flag("follow", t.follow)}
            {flag("compressed", t.compressed)}
            {flag("include", t.include)}
            {flag("silent", t.silent)}
            {flag("insecure", t.insecure)}
          </div>
        </>
      }
      code={<CodeOut code={toCurl(req, o)} c={c} label={t.command} filename="request.sh" />}
    />
  );
}

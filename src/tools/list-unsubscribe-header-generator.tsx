"use client";
import { useState } from "react";
import { Checkbox } from "@/components/ui/Checkbox";
import { Input } from "@/components/ui/Input";
import { Check, Controls, Field, Output, Panel, Segmented, fmt, type ToolProps } from "./kit";
import { CheckList, type Level } from "./_outreach/ui";

/** Folds a header at commas to stay under 78 characters per line (RFC 5322). */
function foldHeader(name: string, parts: string[]) {
  let line = `${name}: `;
  const lines: string[] = [];
  parts.forEach((p, i) => {
    const piece = p + (i < parts.length - 1 ? "," : "");
    if (line.length + piece.length > 78 && line.trim() !== `${name}:`) {
      lines.push(line.trimEnd());
      line = " ";
    }
    line += piece + (i < parts.length - 1 ? " " : "");
  });
  lines.push(line.trimEnd());
  return lines.join("\r\n");
}

const REQS = ["r_auth", "r_dmarc", "r_align", "r_ptr", "r_tls", "r_spam", "r_format", "r_unsub", "r_honor", "r_visible"];

export default function ListUnsubscribeHeaderGenerator({ t, c }: ToolProps) {
  const [mailto, setMailto] = useState("unsubscribe@example.com");
  const [subject, setSubject] = useState("unsubscribe");
  const [url, setUrl] = useState("https://example.com/unsubscribe?id={{recipient_id}}");
  const [oneClick, setOneClick] = useState(true);
  const [fmtKind, setFmtKind] = useState<"raw" | "node" | "python" | "php">("raw");
  const [done, setDone] = useState<string[]>([]);

  const m = mailto.trim().replace(/^mailto:/i, "");
  const u = url.trim();
  const parts: string[] = [];
  if (m) parts.push(`<mailto:${m}${subject.trim() ? `?subject=${encodeURIComponent(subject.trim())}` : ""}>`);
  if (u) parts.push(`<${u}>`);
  const https = /^https:\/\//i.test(u);
  const lu = parts.length ? foldHeader("List-Unsubscribe", parts) : "";
  const post = oneClick && https ? "List-Unsubscribe-Post: List-Unsubscribe=One-Click" : "";
  const raw = [lu, post].filter(Boolean).join("\r\n");
  const unfolded = parts.join(", ");

  const code =
    fmtKind === "raw"
      ? raw
      : fmtKind === "node"
        ? `// Nodemailer\nawait transporter.sendMail({\n  from, to, subject, text,\n  headers: {\n    "List-Unsubscribe": ${JSON.stringify(unfolded)},${post ? `\n    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",` : ""}\n  },\n});`
        : fmtKind === "python"
          ? `# Python email.message.EmailMessage\nmsg["List-Unsubscribe"] = ${JSON.stringify(unfolded)}${post ? `\nmsg["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click"` : ""}`
          : `// PHPMailer\n$mail->addCustomHeader('List-Unsubscribe', ${JSON.stringify(unfolded).replace(/^"|"$/g, "'")});${post ? `\n$mail->addCustomHeader('List-Unsubscribe-Post', 'List-Unsubscribe=One-Click');` : ""}`;

  const checks: { level: Level; text: string }[] = [];
  if (!parts.length) checks.push({ level: "bad", text: t.needOne });
  if (m && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m)) checks.push({ level: "bad", text: t.badMail });
  if (u && !/^https?:\/\/[^\s]+$/i.test(u)) checks.push({ level: "bad", text: t.badUrl });
  if (u && !https) checks.push({ level: oneClick ? "bad" : "warn", text: t.needHttps });
  if (oneClick && https) checks.push({ level: "ok", text: t.oneClickOk });
  if (oneClick && !u) checks.push({ level: "bad", text: t.oneClickNeedsUrl });
  if (post) checks.push({ level: "info", text: t.postBody });
  if (post) checks.push({ level: "info", text: t.dkimCover });
  if (u && !/[?&=/{}%]/.test(u.replace(/^https?:\/\/[^/]+\/?/, ""))) checks.push({ level: "warn", text: t.noToken });
  checks.push({ level: "info", text: t.noAuth });

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.mailto} className="w-full sm:w-64">
          <Input value={mailto} onChange={(e) => setMailto(e.target.value)} dir="ltr" aria-label={t.mailto} />
        </Field>
        <Field label={t.subject} className="w-full sm:w-44">
          <Input value={subject} onChange={(e) => setSubject(e.target.value)} dir="ltr" aria-label={t.subject} />
        </Field>
        <Field label={t.url} className="w-full lg:flex-1" hint={t.urlHint}>
          <Input value={url} onChange={(e) => setUrl(e.target.value)} dir="ltr" type="url" aria-label={t.url} />
        </Field>
        <Check v={oneClick} set={setOneClick} label={t.oneClick} />
      </Controls>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="space-y-3">
          <Segmented
            label={t.format}
            value={fmtKind}
            onChange={setFmtKind}
            options={[
              { value: "raw", label: t.raw },
              { value: "node", label: "Node.js" },
              { value: "python", label: "Python" },
              { value: "php", label: "PHP" },
            ]}
          />
          <Output value={code} c={c} rows={8} label={t.headers} />
        </Panel>
        <Panel className="space-y-3">
          <h3 className="text-sm font-semibold text-text-primary">{t.checks}</h3>
          <CheckList items={checks} />
        </Panel>
      </div>

      <Panel className="space-y-3">
        <div>
          <h3 className="text-sm font-semibold text-text-primary">{t.reqTitle}</h3>
          <p className="text-xs text-text-tertiary">{fmt(t.reqNote, { n: done.length, total: REQS.length })}</p>
        </div>
        <div className="space-y-1">
          {REQS.map((k) => (
            <label key={k} className="flex cursor-pointer items-start gap-2.5 py-1.5 text-sm text-text-primary">
              <Checkbox wrapper="span" className="mt-0.5" checked={done.includes(k)} onChange={(on) => setDone((s) => (on ? [...s, k] : s.filter((x) => x !== k)))} />
              <span className="min-w-0">{t[k]}</span>
            </label>
          ))}
        </div>
        <p className="text-xs text-text-tertiary">{t.coldNote}</p>
      </Panel>
    </div>
  );
}

"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Mail } from "@/components/icons";
import { CopyButton, ErrorText, Output, Panel, PaneHeader, fmt, type ToolProps } from "./kit";
import { buildMailto, isEmail, parseMailto, splitAddrs } from "./_random-2/mailto";
import { QrCard } from "./_random-2/Qr";

const escHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export default function MailtoLinkGenerator({ t, c }: ToolProps) {
  const [to, setTo] = useState("hello@example.com");
  const [cc, setCc] = useState("");
  const [bcc, setBcc] = useState("");
  const [subject, setSubject] = useState("Question about your service");
  const [body, setBody] = useState("Hi,\n\nI'd like to know more about...\n\nThanks!");
  const [text, setText] = useState("Email us");
  const [paste, setPaste] = useState("");
  const [pasteErr, setPasteErr] = useState("");

  const link = buildMailto({ to, cc, bcc, subject, body });
  const bad = [...splitAddrs(to), ...splitAddrs(cc), ...splitAddrs(bcc)].filter((a) => !isEmail(a));
  const html = `<a href="${escHtml(link)}">${escHtml(text || splitAddrs(to)[0] || "Email")}</a>`;
  const md = `[${(text || splitAddrs(to)[0] || "Email").replace(/[[\]]/g, "")}](${link.replace(/\)/g, "%29").replace(/ /g, "%20")})`;

  const load = () => {
    const p = parseMailto(paste);
    if (!p) return setPasteErr(t.notMailto);
    setPasteErr("");
    setTo(p.to);
    setCc(p.cc);
    setBcc(p.bcc);
    setSubject(p.subject);
    setBody(p.body);
  };

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
      <div className="space-y-4">
        <Panel className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Input label={t.to} value={to} onChange={(e) => setTo(e.target.value)} placeholder="name@example.com" dir="ltr" spellCheck={false} />
          </div>
          <Input label={t.cc} value={cc} onChange={(e) => setCc(e.target.value)} dir="ltr" spellCheck={false} />
          <Input label={t.bcc} value={bcc} onChange={(e) => setBcc(e.target.value)} dir="ltr" spellCheck={false} />
          <div className="sm:col-span-2">
            <Input label={t.subject} value={subject} onChange={(e) => setSubject(e.target.value)} dir="auto" />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="mailto-body">
              {t.body}
            </label>
            <textarea id="mailto-body" className="field min-h-32" value={body} onChange={(e) => setBody(e.target.value)} dir="auto" />
          </div>
          <p className="text-xs text-text-tertiary sm:col-span-2">{t.multi}</p>
        </Panel>
        {bad.length > 0 && <ErrorText msg={fmt(t.badAddr, { list: bad.join(", ") })} />}
        <Panel>
          <PaneHeader label={fmt(t.link, { n: link.length })}>
            <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => (location.href = link)}>
              <Mail size={14} aria-hidden="true" />
              {t.test}
            </Button>
            <CopyButton text={link} c={c} />
          </PaneHeader>
          <p className="break-all rounded-xl bg-surface-section px-3 py-2.5 font-mono text-sm text-text-primary" dir="ltr">
            {link}
          </p>
          {link.length > 2000 && <p className="mt-2 text-xs text-semantic-warning">{t.tooLong}</p>}
        </Panel>
        <Panel className="space-y-3">
          <div className="max-w-sm">
            <Input label={t.linkText} value={text} onChange={(e) => setText(e.target.value)} dir="auto" />
          </div>
          <Output value={html} c={c} label={t.html} rows={3} />
          <Output value={md} c={c} label="Markdown" rows={2} />
        </Panel>
        <Panel>
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-60 flex-1">
              <Input label={t.pasteLabel} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="mailto:..." dir="ltr" spellCheck={false} />
            </div>
            <Button variant="secondary" onClick={load} disabled={!paste.trim()}>
              {t.decode}
            </Button>
          </div>
          <ErrorText msg={pasteErr} />
        </Panel>
      </div>
      <QrCard payload={link.length <= 2000 ? link : ""} file="mailto-qr" alt={t.qrAlt} caption={t.qrCaption} tooLongMsg={t.tooLong} />
    </div>
  );
}

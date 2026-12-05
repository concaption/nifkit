"use client";
import { useState } from "react";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Eye, EyeOff } from "@/components/icons";
import { Controls, CopyButton, ErrorText, Field, Panel, Segmented, fmt, type ToolProps } from "./kit";
import { fromB64, fromUtf8, toB64, utf8 } from "./_security-3/bytes";

function Line({ label, value, c }: { label: string; value: string; c: Record<string, string> }) {
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-xl border border-border bg-surface-card p-3 shadow-xs">
      <div className="min-w-0 flex-1">
        <div className="text-xs text-text-secondary">{label}</div>
        <div className="break-all font-mono text-[13px] text-text-primary" dir="ltr">
          {value || <span className="text-text-muted">-</span>}
        </div>
      </div>
      <CopyButton text={value} c={c} />
    </div>
  );
}

const shq = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

export default function BasicAuthGenerator({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"encode" | "decode">("encode");
  const [user, setUser] = useState("admin");
  const [pass, setPass] = useState("");
  const [show, setShow] = useState(false);
  const [url, setUrl] = useState("https://api.example.com/");
  const [header, setHeader] = useState("");

  // Encode
  const token = toB64(utf8(`${user}:${pass}`));
  const userErr = user.includes(":") ? t.colonInUser : null;
  const ctrl = /[\x00-\x1f\x7f]/.test(user + pass) ? t.controlChars : null;
  const nonAscii = /[^\x00-\x7f]/.test(user + pass);

  // Decode: accepts a full header line, "Basic xxx", or the bare token.
  const raw = header.trim().replace(/^authorization\s*:\s*/i, "").replace(/^basic\s+/i, "").trim();
  let decoded: { user: string; pass: string } | null = null;
  let decErr: string | null = null;
  if (raw) {
    const b = fromB64(raw);
    if (!b) decErr = t.badB64;
    else {
      let s: string;
      try {
        s = fromUtf8(b, true);
      } catch {
        // Old clients sent ISO-8859-1.
        s = Array.from(b, (x) => String.fromCharCode(x)).join("");
      }
      const i = s.indexOf(":");
      if (i < 0) decErr = t.noColon;
      else decoded = { user: s.slice(0, i), pass: s.slice(i + 1) };
    }
  }

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          value={mode}
          onChange={setMode}
          label={t.mode}
          options={[
            { value: "encode", label: t.encodeMode },
            { value: "decode", label: t.decodeMode },
          ]}
        />
      </Controls>

      {mode === "encode" ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <Panel className="space-y-3">
            <Input label={t.username} value={user} onChange={(e) => setUser(e.target.value)} dir="ltr" autoComplete="off" spellCheck={false} error={userErr ?? undefined} />
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <Input label={t.password} type={show ? "text" : "password"} value={pass} onChange={(e) => setPass(e.target.value)} dir="ltr" autoComplete="new-password" spellCheck={false} />
              </div>
              <IconButton label={show ? t.hide : t.show} onClick={() => setShow((v) => !v)} className="mb-0.5">
                {show ? <EyeOff size={16} /> : <Eye size={16} />}
              </IconButton>
            </div>
            <Input label={t.url} value={url} onChange={(e) => setUrl(e.target.value)} dir="ltr" spellCheck={false} />
            <ErrorText msg={ctrl} />
            {nonAscii && <p className="text-xs text-text-tertiary">{t.utf8Note}</p>}
          </Panel>
          <div className="space-y-2">
            <Line label={t.headerLine} value={`Authorization: Basic ${token}`} c={c} />
            <Line label={t.headerValue} value={`Basic ${token}`} c={c} />
            <Line label={t.tokenOnly} value={token} c={c} />
            <Line label={t.curlU} value={`curl -u ${shq(`${user}:${pass}`)} ${shq(url || "https://example.com/")}`} c={c} />
            <Line label={t.curlH} value={`curl -H ${shq(`Authorization: Basic ${token}`)} ${shq(url || "https://example.com/")}`} c={c} />
            <Line label={t.fetch} value={`fetch(${JSON.stringify(url || "https://example.com/")}, { headers: { Authorization: ${JSON.stringify(`Basic ${token}`)} } })`} c={c} />
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <Field label={t.pasteHeader} hint={t.pasteHint}>
            <textarea className="field min-h-24 resize-y font-mono text-[13px]" dir="ltr" value={header} onChange={(e) => setHeader(e.target.value)} placeholder="Authorization: Basic YWRtaW46c2VjcmV0" aria-label={t.pasteHeader} spellCheck={false} />
          </Field>
          <ErrorText msg={decErr} />
          {decoded && (
            <div className="grid gap-2 sm:grid-cols-2">
              <Line label={t.username} value={decoded.user} c={c} />
              <Line label={t.password} value={decoded.pass} c={c} />
            </div>
          )}
          {decoded && <p className="text-sm text-text-secondary">{fmt(t.decodedInfo, { n: decoded.pass.length })}</p>}
        </div>
      )}
      <p className="text-xs text-text-tertiary">{t.warning}</p>
    </div>
  );
}

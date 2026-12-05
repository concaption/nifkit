"use client";
// Shared pieces for the connection-string builders: the "paste to parse" box, the extra-parameters
// field and the list of generated outputs with copy buttons.
import { useState, type ReactNode } from "react";
import { Eye, EyeOff } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { CopyButton, ErrorText, type Common } from "../kit";

export type Params = [string, string][];

export function parseParamLines(text: string): Params {
  return text
    .split(/\r?\n|&/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const i = l.indexOf("=");
      return (i < 0 ? [l, ""] : [l.slice(0, i).trim(), l.slice(i + 1).trim()]) as [string, string];
    })
    .filter(([k]) => k);
}

export const paramsToLines = (p: Params) => p.map(([k, v]) => `${k}=${v}`).join("\n");
export const query = (p: Params, sep = "&") => p.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join(sep);
export const dec = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};
export const enc = (s: string) => encodeURIComponent(s);

/** Box where the user pastes an existing string; onParse throws on invalid input. */
export function ParseBox({ label, placeholder, onParse, errorText, id }: { label: string; placeholder: string; onParse: (s: string) => void; errorText: string; id: string }) {
  const [v, setV] = useState("");
  const [err, setErr] = useState(false);
  return (
    <div className="panel space-y-1.5">
      <label htmlFor={id} className="label">
        {label}
      </label>
      <textarea
        id={id}
        className="code-field"
        rows={2}
        value={v}
        placeholder={placeholder}
        spellCheck={false}
        dir="ltr"
        onChange={(e) => {
          const s = e.target.value;
          setV(s);
          if (!s.trim()) return setErr(false);
          try {
            onParse(s.trim());
            setErr(false);
          } catch {
            setErr(true);
          }
        }}
      />
      {err && <ErrorText msg={errorText} />}
    </div>
  );
}

export function ParamsField({ label, value, onChange, hint, id }: { label: string; value: string; onChange: (s: string) => void; hint?: string; id: string }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="label">
        {label}
      </label>
      <textarea id={id} className="code-field" rows={3} value={value} onChange={(e) => onChange(e.target.value)} spellCheck={false} dir="ltr" placeholder="key=value" />
      {hint && <p className="mt-1 text-xs text-text-tertiary">{hint}</p>}
    </div>
  );
}

/** Password input with a show/hide toggle. */
export function SecretInput({ label, value, onChange, show, hide, id }: { label: string; value: string; onChange: (s: string) => void; show: string; hide: string; id: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="label">
        {label}
      </label>
      <div className="relative">
        <input id={id} type={visible ? "text" : "password"} className="field pe-10" value={value} onChange={(e) => onChange(e.target.value)} autoComplete="off" spellCheck={false} dir="ltr" />
        <span className="absolute end-1 top-1/2 -translate-y-1/2">
          <IconButton label={visible ? hide : show} size="sm" variant="ghost" onClick={() => setVisible(!visible)}>
            {visible ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
          </IconButton>
        </span>
      </div>
    </div>
  );
}

export function TextField({ label, value, onChange, placeholder, id, mono = true }: { label: string; value: string; onChange: (s: string) => void; placeholder?: string; id: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="label">
        {label}
      </label>
      <input id={id} className={mono ? "field font-mono text-[13px]" : "field"} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} spellCheck={false} autoComplete="off" dir="ltr" />
    </div>
  );
}

export function Outputs({ rows, c }: { rows: [ReactNode, string][]; c: Common }) {
  return (
    <div className="panel divide-y divide-border p-0">
      {rows.map(([k, v], i) => (
        <div key={i} className="flex flex-col gap-1.5 px-4 py-3 sm:flex-row sm:items-start sm:gap-4">
          <span className="text-sm text-text-secondary sm:w-44 sm:shrink-0 sm:pt-1">{k}</span>
          <pre className="min-w-0 flex-1 whitespace-pre-wrap rounded-lg bg-surface-section px-2.5 py-1.5 font-mono text-[13px] text-text-primary [overflow-wrap:anywhere]" dir="ltr">
            {v}
          </pre>
          <CopyButton text={v} c={c} />
        </div>
      ))}
    </div>
  );
}

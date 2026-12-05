"use client";
import { DateTimePicker } from "@/components/ui/DatePicker";
import { useDeferredValue, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, Controls, CopyButton, Field, Output, PaneHeader, Segmented, fmt, type ToolProps } from "./kit";

type Cookie = { name: string; value: string; decoded: string; attrs: [string, string][]; warnings: string[]; info: string[] };

function decode(v: string) {
  let s = v;
  if (/^".*"$/.test(s)) s = s.slice(1, -1);
  try {
    return decodeURIComponent(s.replace(/\+/g, " "));
  } catch {
    return s;
  }
}
function sniff(v: string, t: Record<string, string>): string[] {
  const out: string[] = [];
  if (/^eyJ[\w-]+\.[\w-]+\.[\w-]*$/.test(v)) {
    try {
      const p = JSON.parse(atob(v.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
      out.push(fmt(t.looksJwt, { claims: Object.keys(p).join(", ") }));
      if (typeof p.exp === "number") out.push(fmt(t.jwtExp, { d: new Date(p.exp * 1000).toISOString() }));
    } catch {
      out.push(fmt(t.looksJwt, { claims: "?" }));
    }
  } else if (/^s%3A|^s:/.test(v)) out.push(t.looksSigned);
  else if (/^[A-Za-z0-9+/]{16,}={0,2}$/.test(v) && v.length % 4 === 0) {
    try {
      const d = atob(v);
      if (/^[\x20-\x7e\s]+$/.test(d)) out.push(fmt(t.looksB64, { d: d.length > 80 ? d.slice(0, 80) + "..." : d }));
    } catch {
      /* not base64 */
    }
  } else if (/^GA\d\.\d\.\d+\.\d+$/.test(v)) out.push(t.looksGa);
  if (/^[\[{]/.test(v)) out.push(t.looksJson);
  return out;
}

function parseCookieHeader(s: string, t: Record<string, string>): Cookie[] {
  const body = s.replace(/^\s*cookie\s*:\s*/i, "");
  return body
    .split(/;\s*/)
    .filter((p) => p.trim())
    .map((p) => {
      const eq = p.indexOf("=");
      const name = (eq < 0 ? "" : p.slice(0, eq)).trim();
      const value = (eq < 0 ? p : p.slice(eq + 1)).trim();
      return { name, value, decoded: decode(value), attrs: [], warnings: eq < 0 ? [t.noEquals] : [], info: sniff(decode(value), t) };
    });
}

function parseSetCookie(line: string, t: Record<string, string>, now: number): Cookie {
  const body = line.replace(/^\s*set-cookie\s*:\s*/i, "");
  const parts = body.split(";");
  const first = parts.shift() ?? "";
  const eq = first.indexOf("=");
  const name = (eq < 0 ? "" : first.slice(0, eq)).trim();
  const value = (eq < 0 ? first : first.slice(eq + 1)).trim();
  const attrs: [string, string][] = [];
  const map = new Map<string, string>();
  for (const a of parts) {
    if (!a.trim()) continue;
    const i = a.indexOf("=");
    const k = (i < 0 ? a : a.slice(0, i)).trim();
    const v = i < 0 ? "" : a.slice(i + 1).trim();
    attrs.push([k, v]);
    map.set(k.toLowerCase(), v);
  }
  const w: string[] = [];
  const info: string[] = sniff(decode(value), t);
  const secure = map.has("secure");
  const ss = map.get("samesite")?.toLowerCase();
  if (ss === "none" && !secure) w.push(t.wNoneSecure);
  if (ss && !["lax", "strict", "none"].includes(ss)) w.push(t.wBadSameSite);
  if (!ss) info.push(t.iDefaultLax);
  if (name.startsWith("__Secure-") && !secure) w.push(t.wSecurePrefix);
  if (name.startsWith("__Host-") && (!secure || map.has("domain") || map.get("path") !== "/")) w.push(t.wHostPrefix);
  if (map.has("partitioned") && !secure) w.push(t.wPartitioned);
  if (/sess|token|auth|sid|jwt/i.test(name) && !map.has("httponly")) w.push(t.wHttpOnly);
  if (/sess|token|auth|sid|jwt/i.test(name) && !secure) w.push(t.wSecure);
  if (map.has("max-age")) {
    const n = Number(map.get("max-age"));
    if (Number.isNaN(n)) w.push(t.wBadMaxAge);
    else info.push(n <= 0 ? t.iDeleted : fmt(t.iMaxAge, { d: new Date(now + n * 1000).toISOString(), h: (n / 3600).toFixed(n < 3600 ? 2 : 1) }));
    if (n > 400 * 86400) info.push(t.iCapped);
  } else if (map.has("expires")) {
    const d = Date.parse(map.get("expires")!);
    if (Number.isNaN(d)) w.push(t.wBadExpires);
    else info.push(d < now ? t.iExpired : fmt(t.iExpires, { d: new Date(d).toISOString() }));
  } else info.push(t.iSession);
  if (map.has("domain")) info.push(fmt(t.iDomain, { d: map.get("domain")!.replace(/^\./, "") }));
  if (/[\s",;\\]/.test(value) && !/^".*"$/.test(value)) w.push(t.wValueChars);
  if (!name) w.push(t.noEquals);
  return { name, value, decoded: decode(value), attrs, warnings: w, info };
}

export default function CookieParser({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"parse" | "build">("parse");
  const [input, setInput] = useState(
    "Set-Cookie: sessionid=38afes7a8; Path=/; Max-Age=3600; HttpOnly; Secure; SameSite=Lax\nSet-Cookie: __Host-csrf=Zm9vYmFyYmF6cXV4MTIz; Path=/; Secure; SameSite=Strict\nSet-Cookie: theme=dark%20mode; Expires=Wed, 21 Oct 2026 07:28:00 GMT; SameSite=None\nSet-Cookie: auth_token=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMiLCJleHAiOjE5MDAwMDAwMDB9.sig; Domain=.example.com; Path=/",
  );
  const di = useDeferredValue(input);
  const cookies = useMemo(() => {
    const now = Date.now();
    const lines = di.split(/\r?\n/).filter((l) => l.trim());
    const isSet = lines.some((l) => /^\s*set-cookie\s*:/i.test(l)) || lines.some((l) => /;\s*(path|domain|expires|max-age|secure|httponly|samesite)\b/i.test(l));
    return { isSet, list: isSet ? lines.map((l) => parseSetCookie(l, t, now)) : lines.flatMap((l) => parseCookieHeader(l, t)) };
  }, [di, t]);

  // builder
  const [b, setB] = useState({ name: "session", value: "abc123", path: "/", domain: "", maxAge: 86400 as number | null, expires: "", secure: true, httpOnly: true, sameSite: "Lax", partitioned: false, encode: true });
  const set = <K extends keyof typeof b>(k: K, v: (typeof b)[K]) => setB((x) => ({ ...x, [k]: v }));
  const val = b.encode ? encodeURIComponent(b.value) : b.value;
  const attrs = [
    b.path && `Path=${b.path}`,
    b.domain && `Domain=${b.domain}`,
    b.maxAge !== null && `Max-Age=${b.maxAge}`,
    b.expires && `Expires=${new Date(b.expires).toUTCString()}`,
    b.secure && "Secure",
    b.httpOnly && "HttpOnly",
    b.sameSite && `SameSite=${b.sameSite}`,
    b.partitioned && "Partitioned",
  ].filter(Boolean) as string[];
  const header = `Set-Cookie: ${b.name}=${val}${attrs.length ? "; " + attrs.join("; ") : ""}`;
  const js = `document.cookie = ${JSON.stringify(`${b.name}=${val}${attrs.filter((a) => a !== "HttpOnly").length ? "; " + attrs.filter((a) => a !== "HttpOnly").join("; ") : ""}`)};`;
  const built = parseSetCookie(header, t, Date.now());

  return (
    <div className="space-y-4">
      <Segmented label={t.mode} value={mode} onChange={setMode} options={[{ value: "parse", label: t.parse }, { value: "build", label: t.build }]} />
      {mode === "parse" ? (
        <>
          <div>
            <PaneHeader label={t.input} htmlFor="ck-in" />
            <textarea id="ck-in" className="code-field min-h-32" dir="ltr" spellCheck={false} value={input} onChange={(e) => setInput(e.target.value)} placeholder={t.placeholder} />
            <p className="mt-1 text-xs text-text-tertiary">{cookies.isSet ? t.detectedSet : t.detectedCookie}</p>
          </div>
          <div className="space-y-3">
            {cookies.list.map((ck, i) => (
              <div key={i} className="panel space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <code className="break-all font-mono text-sm font-semibold text-text-primary" dir="ltr">{ck.name || t.noName}</code>
                  {ck.warnings.length > 0 && <Badge variant="warning">{fmt(t.nWarnings, { n: ck.warnings.length })}</Badge>}
                  <div className="ms-auto">
                    <CopyButton text={ck.decoded} c={c} />
                  </div>
                </div>
                <table className="w-full text-sm">
                  <tbody>
                    <tr className="border-t border-border">
                      <th scope="row" className="w-32 py-1.5 pe-3 text-start font-medium text-text-secondary">{t.value}</th>
                      <td className="break-all py-1.5 font-mono text-[12.5px]" dir="ltr">{ck.value}</td>
                    </tr>
                    {ck.decoded !== ck.value && (
                      <tr className="border-t border-border">
                        <th scope="row" className="py-1.5 pe-3 text-start font-medium text-text-secondary">{t.decoded}</th>
                        <td className="break-all py-1.5 font-mono text-[12.5px]" dir="ltr">{ck.decoded}</td>
                      </tr>
                    )}
                    {ck.attrs.map(([k, v], j) => (
                      <tr key={j} className="border-t border-border">
                        <th scope="row" className="py-1.5 pe-3 text-start font-medium text-text-secondary" dir="ltr">{k}</th>
                        <td className="py-1.5">
                          <code className="break-all font-mono text-[12.5px]" dir="ltr">{v || "✓"}</code>
                          {t["a_" + k.toLowerCase()] && <span className="block text-xs text-text-tertiary">{t["a_" + k.toLowerCase()]}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {ck.info.map((x, j) => (
                  <p key={j} className="text-xs text-text-secondary">{x}</p>
                ))}
                {ck.warnings.map((x, j) => (
                  <p key={j} className="text-xs text-semantic-warning">{x}</p>
                ))}
              </div>
            ))}
          </div>
        </>
      ) : (
        <>
          <Controls>
            <Field label={t.name} htmlFor="cb-n">
              <input id="cb-n" className="field w-40 font-mono" dir="ltr" value={b.name} onChange={(e) => set("name", e.target.value)} />
            </Field>
            <Field label={t.value} htmlFor="cb-v" className="min-w-0 flex-1 basis-48">
              <input id="cb-v" className="field font-mono" dir="ltr" value={b.value} onChange={(e) => set("value", e.target.value)} />
            </Field>
            <Field label="Path" htmlFor="cb-p">
              <input id="cb-p" className="field w-28 font-mono" dir="ltr" value={b.path} onChange={(e) => set("path", e.target.value)} />
            </Field>
            <Field label="Domain" htmlFor="cb-d">
              <input id="cb-d" className="field w-44 font-mono" dir="ltr" value={b.domain} onChange={(e) => set("domain", e.target.value)} placeholder="example.com" />
            </Field>
            <NumberField label="Max-Age" value={b.maxAge} onChange={(v) => set("maxAge", v)} allowEmpty suffix={t.seconds} />
            <Field label="Expires" htmlFor="cb-e">
              <DateTimePicker id="cb-e" value={b.expires} onChange={(v) => set("expires", v)} clearable />
            </Field>
            <Select label="SameSite" value={b.sameSite} onChange={(v) => set("sameSite", v)} options={[{ value: "Lax", label: "Lax" }, { value: "Strict", label: "Strict" }, { value: "None", label: "None" }, { value: "", label: t.notSet }]} />
            <Check label="Secure" v={b.secure} set={(v) => set("secure", v)} />
            <Check label="HttpOnly" v={b.httpOnly} set={(v) => set("httpOnly", v)} />
            <Check label="Partitioned" v={b.partitioned} set={(v) => set("partitioned", v)} />
            <Check label={t.encode} v={b.encode} set={(v) => set("encode", v)} />
          </Controls>
          <Output value={header} c={c} label={t.header} rows={3} />
          <Output value={js} c={c} label={t.js} rows={3} />
          {b.httpOnly && <p className="text-xs text-text-tertiary">{t.jsNoHttpOnly}</p>}
          {[...built.warnings].map((x, j) => (
            <p key={j} className="text-sm text-semantic-warning">{x}</p>
          ))}
        </>
      )}
    </div>
  );
}

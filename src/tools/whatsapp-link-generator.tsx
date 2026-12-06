"use client";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import QRCode from "qrcode";
import { ExternalLink } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Check, CopyButton, DownloadButton, ErrorText, Output, Panel, PaneHeader, Segmented, download, fmt, type ToolProps } from "./kit";
import { DIAL } from "./_social-2/dial";
import { intlLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Colours of the chat app being previewed (content, not Nifkit chrome: they stay fixed in every theme). */
const CHAT = { wall: "#efeae2", bubble: "#d9fdd3", meta: "text-[#54656f]", text: "text-[#111b21]", muted: "text-[#667781]" } as const;

/** Render chat formatting: *bold*, _italic_, ~strike~, ```mono```, `code`. Returns React nodes, never HTML. */
function formatChat(s: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /```([\s\S]+?)```|`([^`\n]+)`|\*([^*\n]+)\*|_([^_\n]+)_|~([^~\n]+)~/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index));
    if (m[1] !== undefined || m[2] !== undefined) out.push(<code key={k++} className="font-mono text-[0.92em]">{m[1] ?? m[2]}</code>);
    else if (m[3] !== undefined) out.push(<strong key={k++}>{formatChat(m[3])}</strong>);
    else if (m[4] !== undefined) out.push(<em key={k++}>{formatChat(m[4])}</em>);
    else out.push(<s key={k++}>{formatChat(m[5]!)}</s>);
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}

export default function WhatsappLinkGenerator({ t, c }: ToolProps) {
  const [cc, setCc] = useState("US");
  const [phone, setPhone] = useState("");
  const [msg, setMsg] = useState("");
  const [noNumber, setNoNumber] = useState(false);
  const [style, setStyle] = useState<"wa" | "api">("wa");
  const [qr, setQr] = useState("");
  const [qrSvg, setQrSvg] = useState("");
  const [locale, setLocale] = useState("en");
  const ta = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setLocale(intlLocale(document.documentElement.lang) || "en");
    // Guess the country from the browser's region, if it has one.
    const region = (navigator.language.split("-")[1] ?? "").toUpperCase();
    if (DIAL.some(([r]) => r === region)) setCc(region);
  }, []);

  const countries = useMemo(() => {
    let names: Intl.DisplayNames | null = null;
    try {
      names = new Intl.DisplayNames([locale, "en"], { type: "region" });
    } catch {
      names = null;
    }
    return DIAL.map(([r, d]) => ({ value: r, label: `${names?.of(r) ?? r} (+${d})`, dial: d })).sort((a, b) => a.label.localeCompare(b.label, locale));
  }, [locale]);

  const dial = DIAL.find(([r]) => r === cc)?.[1] ?? "";
  // Accept numbers typed in any style: +44 20..., 0044..., (020) 7946-0018. A typed + or 00 prefix wins over the country picker.
  const raw = phone.trim();
  const digits = raw.replace(/\D/g, "");
  let full = "";
  if (raw.startsWith("+")) full = digits;
  else if (digits.startsWith("00")) full = digits.slice(2);
  else if (digits) full = dial + digits.replace(/^0+/, "");
  const valid = noNumber || (full.length >= 8 && full.length <= 15);
  const text = msg ? encodeURIComponent(msg) : "";
  const link = noNumber
    ? style === "wa"
      ? `https://wa.me/${text ? `?text=${text}` : ""}`
      : `https://api.whatsapp.com/send${text ? `?text=${text}` : ""}`
    : full
      ? style === "wa"
        ? `https://wa.me/${full}${text ? `?text=${text}` : ""}`
        : `https://api.whatsapp.com/send?phone=${full}${text ? `&text=${text}` : ""}`
      : "";

  useEffect(() => {
    if (!link || !valid) return setQr(""), setQrSvg("");
    let live = true;
    const o = { margin: 2, width: 512, errorCorrectionLevel: "M" as const };
    Promise.all([QRCode.toDataURL(link, o), QRCode.toString(link, { ...o, type: "svg" })])
      .then(([p, s]) => live && (setQr(p), setQrSvg(s)))
      .catch(() => live && (setQr(""), setQrSvg("")));
    return () => {
      live = false;
    };
  }, [link, valid]);

  const wrap = (mark: string) => {
    const el = ta.current;
    if (!el) return;
    const [a, b] = [el.selectionStart, el.selectionEnd];
    const sel = msg.slice(a, b) || t.sampleWord;
    const next = msg.slice(0, a) + mark + sel + mark + msg.slice(b);
    setMsg(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a + mark.length, a + mark.length + sel.length);
    });
  };

  const html = link ? `<a href="${link.replace(/&/g, "&amp;")}" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:8px;padding:10px 18px;border-radius:999px;background:#25D366;color:#fff;font:600 15px/1 system-ui,sans-serif;text-decoration:none">${t.buttonText.replace(/</g, "&lt;")}</a>` : "";
  const shown = noNumber ? "" : full ? `+${full}` : "";

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div className="min-w-0 space-y-4">
        <Panel className="space-y-4">
          <Check label={t.noNumber} v={noNumber} set={setNoNumber} />
          {!noNumber && (
            <div className="grid gap-4 sm:grid-cols-[minmax(0,240px)_1fr]">
              <Select label={t.country} value={cc} onChange={setCc} options={countries} searchable />
              <div className="min-w-0">
                <label className="label" htmlFor="wa-phone">
                  {t.phone}
                </label>
                <div className="flex">
                  <span className="inline-flex items-center rounded-s-xl border border-e-0 border-border bg-surface-section px-3 text-sm text-text-secondary" dir="ltr">
                    +{dial}
                  </span>
                  <input id="wa-phone" type="tel" inputMode="tel" autoComplete="tel" className="field rounded-s-none" dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="20 7946 0018" />
                </div>
                <p className="mt-1 text-xs text-text-tertiary">{t.phoneHint}</p>
              </div>
            </div>
          )}
          <div>
            <PaneHeader label={t.message} htmlFor="wa-msg">
              {(
                [
                  ["*", "B", t.bold, "font-bold"],
                  ["_", "I", t.italic, "italic"],
                  ["~", "S", t.strike, "line-through"],
                  ["```", "</>", t.mono, "font-mono"],
                ] as const
              ).map(([m, l, name, cls]) => (
                <Button key={m} size="sm" variant="ghost" aria-label={name} title={name} onClick={() => wrap(m)}>
                  <span className={cls}>{l}</span>
                </Button>
              ))}
            </PaneHeader>
            <textarea id="wa-msg" ref={ta} className="field min-h-28 resize-y" dir="auto" value={msg} onChange={(e) => setMsg(e.target.value)} placeholder={t.messagePh} />
            <p className="mt-1 text-xs text-text-tertiary">{fmt(t.chars, { n: [...msg].length })}</p>
          </div>
          <Segmented
            label={t.linkStyle}
            showLabel
            value={style}
            onChange={setStyle}
            options={[
              { value: "wa", label: "wa.me" },
              { value: "api", label: "api.whatsapp.com" },
            ]}
          />
          {!valid && full && <ErrorText msg={t.badNumber} />}
        </Panel>
        {link && valid && (
          <>
            <div className="panel space-y-2">
              <PaneHeader label={t.link}>
                <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-brand-primary hover:bg-brand-primary-light">
                  <ExternalLink size={14} aria-hidden="true" />
                  {t.test}
                </a>
                <CopyButton text={link} c={c} variant="primary" />
              </PaneHeader>
              <p className="subpanel break-all font-mono text-[13px] text-text-primary" dir="ltr">
                {link}
              </p>
            </div>
            <Output value={html} c={c} label={t.htmlButton} rows={4} />
          </>
        )}
      </div>
      <div className="min-w-0 space-y-4 lg:sticky lg:top-20 lg:self-start">
        <Panel className="space-y-3">
          <p className="text-sm font-medium text-text-primary">{t.preview}</p>
          <div className="rounded-xl p-3" style={{ background: CHAT.wall }}>
            <p className={cn("mb-2 text-center text-[11px]", CHAT.meta)} dir="ltr">
              {shown || t.anyContact}
            </p>
            <div className={cn("ms-auto w-fit max-w-[90%] whitespace-pre-wrap break-words rounded-lg rounded-se-none px-2.5 py-1.5 text-[14px] shadow-xs", CHAT.text)} style={{ background: CHAT.bubble }} dir="auto">
              {msg ? formatChat(msg) : <span className={CHAT.muted}>{t.emptyMessage}</span>}
            </div>
          </div>
        </Panel>
        {qr && (
          <Panel className="flex flex-col items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt={t.qrAlt} className="aspect-square w-full max-w-60 rounded-lg border border-border" />
            <div className="flex flex-wrap justify-center gap-2">
              <Button size="sm" variant="secondary" onClick={() => fetch(qr).then((r) => r.blob()).then((b) => download(b, "whatsapp-qr.png"))}>
                PNG
              </Button>
              <DownloadButton data={qrSvg} filename="whatsapp-qr.svg" type="image/svg+xml" c={c} label="SVG" />
            </div>
            <p className="text-center text-xs text-text-tertiary">{t.qrHint}</p>
          </Panel>
        )}
      </div>
    </div>
  );
}

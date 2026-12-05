"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { ExternalLink } from "@/components/icons";
import { Controls, CopyButton, ErrorText, Output, PaneHeader, Panel, fmt, type ToolProps } from "./kit";
import { QrCard } from "./_random-2/Qr";

// Currencies PayPal accepts for payments (ISO 4217). Zero-decimal currencies cannot take cents.
const CURRENCIES = ["USD", "EUR", "GBP", "AUD", "CAD", "CHF", "CZK", "DKK", "HKD", "HUF", "ILS", "JPY", "MXN", "NOK", "NZD", "PHP", "PLN", "SEK", "SGD", "THB", "TWD", "BRL", "MYR"];
const NO_DECIMALS = new Set(["HUF", "JPY", "TWD"]);

const escHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export default function PaypalLinkGenerator({ t, c }: ToolProps) {
  const [user, setUser] = useState("");
  const [amount, setAmount] = useState<number | null>(25);
  const [cur, setCur] = useState("USD");
  const [label, setLabel] = useState("Pay with PayPal");
  const [fg, setFg] = useState("#003087");

  // PayPal.me names: letters and digits only, up to 20 characters.
  const clean = user.trim().replace(/^@/, "").replace(/^https?:\/\/(www\.)?paypal\.me\//i, "").split(/[/?#]/)[0];
  const badUser = clean && !/^[A-Za-z0-9]{1,20}$/.test(clean);
  const name = clean || "yourname";
  const amt = amount && amount > 0 ? (NO_DECIMALS.has(cur) ? String(Math.round(amount)) : (Math.round(amount * 100) / 100).toFixed(2).replace(/\.00$/, "")) : "";
  const link = `https://paypal.me/${name}${amt ? `/${amt}${cur}` : ""}`;
  const html = `<a href="${link}" target="_blank" rel="noopener" style="display:inline-block;padding:10px 20px;border-radius:999px;background:#ffc439;color:#111;font:600 15px system-ui,sans-serif;text-decoration:none">${escHtml(label)}</a>`;
  const md = `[${label.replace(/[[\]]/g, "")}](${link})`;
  const ready = !!clean && !badUser;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="space-y-4">
        <Controls>
          <div className="min-w-56 flex-1">
            <Input label={t.user} value={user} onChange={(e) => setUser(e.target.value)} placeholder="yourname" dir="ltr" autoComplete="off" spellCheck={false} error={badUser ? t.badUser : undefined} />
          </div>
          <div className="w-40">
            <NumberField label={t.amount} value={amount} onChange={setAmount} min={0} step={NO_DECIMALS.has(cur) ? 1 : 0.01} allowEmpty />
          </div>
          <Select label={t.currency} value={cur} onChange={setCur} containerClassName="w-32" options={CURRENCIES.map((x) => ({ value: x, label: x }))} />
        </Controls>
        <p className="text-xs text-text-tertiary">{t.amountHint}</p>
        <Panel>
          <PaneHeader label={t.link}>
            <Button size="sm" variant="secondary" className="gap-1.5" disabled={!ready} onClick={() => window.open(link, "_blank", "noopener")}>
              <ExternalLink size={14} aria-hidden="true" />
              {t.test}
            </Button>
            <CopyButton text={ready ? link : ""} c={c} />
          </PaneHeader>
          <p className="break-all rounded-xl bg-surface-section px-3 py-2.5 font-mono text-sm text-text-primary" dir="ltr">
            {link}
          </p>
          {!clean && <ErrorText msg={t.enterUser} />}
        </Panel>
        <Panel className="space-y-3">
          <div className="min-w-56">
            <Input label={t.buttonText} value={label} onChange={(e) => setLabel(e.target.value)} dir="auto" />
          </div>
          <div className="rounded-xl border border-border bg-surface-section p-4">
            <span className="mb-2 block text-xs text-text-tertiary">{t.preview}</span>
            <span className="inline-block rounded-full bg-[#ffc439] px-5 py-2.5 text-[15px] font-semibold text-[#111]" dir="auto">
              {label}
            </span>
          </div>
          <Output value={html} c={c} label={t.html} rows={3} />
          <Output value={md} c={c} label="Markdown" rows={1} />
        </Panel>
        <p className="text-xs text-text-tertiary">{fmt(t.note, { cur })}</p>
      </div>
      <QrCard payload={ready ? link : ""} file={`paypal-${name}`} alt={t.qrAlt} caption={ready ? link : t.enterUser} tooLongMsg={t.enterUser} fg={fg} onFg={setFg} colorLabel={t.color} />
    </div>
  );
}

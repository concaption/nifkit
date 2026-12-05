"use client";
import { useEffect, useMemo, useState } from "react";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { CopyButton, ErrorText, Field, Panel, download, type ToolProps } from "./kit";

const FIELDS = ["first", "last", "org", "title", "mobile", "work", "email", "website", "street", "city", "region", "postal", "country"] as const;
type F = (typeof FIELDS)[number];

const esc = (s: string) => s.trim().replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/[,;]/g, (m) => "\\" + m);

function vcard(v: Record<F, string>, note: string) {
  const L = ["BEGIN:VCARD", "VERSION:3.0", `N:${esc(v.last)};${esc(v.first)};;;`, `FN:${esc(`${v.first} ${v.last}`.trim() || v.org)}`];
  if (v.org.trim()) L.push(`ORG:${esc(v.org)}`);
  if (v.title.trim()) L.push(`TITLE:${esc(v.title)}`);
  if (v.mobile.trim()) L.push(`TEL;TYPE=CELL:${v.mobile.trim()}`);
  if (v.work.trim()) L.push(`TEL;TYPE=WORK,VOICE:${v.work.trim()}`);
  if (v.email.trim()) L.push(`EMAIL;TYPE=INTERNET:${v.email.trim()}`);
  if (v.website.trim()) L.push(`URL:${v.website.trim()}`);
  if ([v.street, v.city, v.region, v.postal, v.country].some((x) => x.trim())) L.push(`ADR;TYPE=WORK:;;${esc(v.street)};${esc(v.city)};${esc(v.region)};${esc(v.postal)};${esc(v.country)}`);
  if (note.trim()) L.push(`NOTE:${esc(note)}`);
  L.push("END:VCARD");
  return L.join("\r\n");
}

export default function VcardQr({ t, c }: ToolProps) {
  const [v, setV] = useState<Record<F, string>>({ first: "Alex", last: "Morgan", org: "Example Studio", title: "Founder", mobile: "+1 555 010 2030", work: "", email: "alex@example.com", website: "https://example.com", street: "", city: "", region: "", postal: "", country: "" });
  const [note, setNote] = useState("");
  const [size, setSize] = useState("512");
  const [ecc, setEcc] = useState("M");
  const [fg, setFg] = useState("#000000");
  const [bg, setBg] = useState("#ffffff");
  const [png, setPng] = useState("");
  const [svg, setSvg] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const text = useMemo(() => vcard(v, note), [v, note]);
  const empty = !`${v.first}${v.last}${v.org}`.trim();
  useEffect(() => {
    if (empty) {
      setPng("");
      setSvg("");
      return;
    }
    let live = true;
    (async () => {
      try {
        const QR = (await import("qrcode")).default;
        const o = { width: +size, margin: 2, errorCorrectionLevel: ecc as "L" | "M" | "Q" | "H", color: { dark: fg, light: bg } };
        const [p, s] = await Promise.all([QR.toDataURL(text, o), QR.toString(text, { ...o, type: "svg" })]);
        if (!live) return;
        setPng(p);
        setSvg(s);
        setErr(null);
      } catch {
        if (live) {
          setPng("");
          setSvg("");
          setErr(t.tooLong);
        }
      }
    })();
    return () => {
      live = false;
    };
  }, [text, size, ecc, fg, bg, empty, t.tooLong]);

  const name = (`${v.first}-${v.last}`.replace(/^-|-$/g, "") || v.org || "contact").replace(/[^\w.-]+/g, "_");
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[1fr_320px]">
      <div className="min-w-0 space-y-4">
        <Panel className="grid gap-4 sm:grid-cols-2">
          {FIELDS.map((k) => (
            <Input
              key={k}
              label={t["f_" + k]}
              value={v[k]}
              dir={k === "mobile" || k === "work" || k === "email" || k === "website" ? "ltr" : "auto"}
              type={k === "email" ? "email" : k === "mobile" || k === "work" ? "tel" : k === "website" ? "url" : "text"}
              onChange={(e) => setV((p) => ({ ...p, [k]: e.target.value }))}
            />
          ))}
          <div className="sm:col-span-2">
            <Textarea label={t.note} rows={2} dir="auto" className="resize-y text-sm" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </Panel>
        <Panel className="grid gap-4 sm:grid-cols-2">
          <Select label={t.size} value={size} onChange={setSize} options={[256, 512, 1024, 2048].map((s) => ({ value: String(s), label: `${s} x ${s} px` }))} />
          <Select
            label={t.ecc}
            value={ecc}
            onChange={setEcc}
            options={[
              { value: "L", label: "L - 7%" },
              { value: "M", label: "M - 15%" },
              { value: "Q", label: "Q - 25%" },
              { value: "H", label: "H - 30%" },
            ]}
          />
          <Field label={t.color} htmlFor="vc-fg">
            <input id="vc-fg" type="color" className="color-input w-full" value={fg} onChange={(e) => setFg(e.target.value)} />
          </Field>
          <Field label={t.background} htmlFor="vc-bg">
            <input id="vc-bg" type="color" className="color-input w-full" value={bg} onChange={(e) => setBg(e.target.value)} />
          </Field>
        </Panel>
      </div>
      <div className="space-y-4 lg:sticky lg:top-20">
        <Panel className="flex flex-col items-center gap-3">
          {png ? <img src={png} alt={t.previewAlt} className="aspect-square w-full max-w-72 rounded-lg border border-border" /> : <div className="grid aspect-square w-full max-w-72 place-items-center rounded-lg bg-surface-section p-4 text-center text-sm text-text-tertiary">{t.needName}</div>}
          <ErrorText msg={err} />
          <div className="grid w-full grid-cols-2 gap-2">
            <Button className="gap-1.5" disabled={!png} onClick={async () => download(await (await fetch(png)).blob(), `${name}-qr.png`)}>
              <Download size={15} aria-hidden="true" />
              PNG
            </Button>
            <Button variant="secondary" className="gap-1.5" disabled={!svg} onClick={() => download(svg, `${name}-qr.svg`, "image/svg+xml")}>
              <Download size={15} aria-hidden="true" />
              SVG
            </Button>
          </div>
          <Button variant="secondary" className="w-full gap-1.5" disabled={empty} onClick={() => download(text, `${name}.vcf`, "text/vcard;charset=utf-8")}>
            <Download size={15} aria-hidden="true" />
            {t.vcf}
          </Button>
        </Panel>
        <Panel className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-text-primary">vCard</span>
            <CopyButton text={text} c={c} />
          </div>
          <pre className="max-h-56 overflow-auto rounded-xl bg-surface-section p-3 font-mono text-xs leading-5 text-text-secondary" dir="ltr">
            {text}
          </pre>
          <p className="text-xs text-text-tertiary">{t.tip}</p>
        </Panel>
      </div>
    </div>
  );
}

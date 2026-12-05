"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Download, Eye, EyeOff } from "@/components/icons";
import { Check, ErrorText, Panel, download, type ToolProps } from "./kit";

type Sec = "WPA" | "WEP" | "nopass";

// Special characters in the Wi-Fi QR format must be backslash-escaped.
const esc = (s: string) => s.replace(/([\;,:"])/g, "\\$1");

async function card(png: string, title: string, ssid: string, pass: string, passLabel: string) {
  const img = new Image();
  img.src = png;
  await img.decode();
  const W = 800, H = 1060;
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d")!;
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, W, H);
  g.fillStyle = "#111111";
  g.textAlign = "center";
  g.font = "600 44px system-ui, sans-serif";
  g.fillText(title, W / 2, 90);
  g.drawImage(img, 100, 140, 600, 600);
  g.font = "600 38px system-ui, sans-serif";
  g.fillText(ssid, W / 2, 830, W - 80);
  if (pass) {
    g.fillStyle = "#555555";
    g.font = "28px system-ui, sans-serif";
    g.fillText(passLabel, W / 2, 900);
    g.fillStyle = "#111111";
    g.font = "34px ui-monospace, Menlo, monospace";
    g.fillText(pass, W / 2, 950, W - 80);
  }
  return new Promise<Blob>((r) => cv.toBlob((b) => r(b!), "image/png"));
}

export default function WifiQr({ t }: ToolProps) {
  const [ssid, setSsid] = useState("");
  const [pass, setPass] = useState("");
  const [sec, setSec] = useState<Sec>("WPA");
  const [hidden, setHidden] = useState(false);
  const [show, setShow] = useState(false);
  const [fg, setFg] = useState("#000000");
  const [png, setPng] = useState("");
  const [svg, setSvg] = useState("");
  // Until the user types a name, preview a code for the placeholder network so the page is not empty.
  const name = ssid || t.ssidPlaceholder;
  const payload = `WIFI:T:${sec};S:${esc(name)};${sec !== "nopass" ? `P:${esc(pass)};` : ""}${hidden ? "H:true;" : ""};`;
  const weak = sec === "WPA" && pass && pass.length < 8 ? t.shortPass : sec === "WEP" && pass && ![5, 13, 10, 26].includes(pass.length) ? t.wepLen : null;

  useEffect(() => {
    const o = { width: 1024, margin: 2, errorCorrectionLevel: "M" as const, color: { dark: fg, light: "#ffffff" } };
    QRCode.toDataURL(payload, o).then(setPng).catch(() => setPng(""));
    QRCode.toString(payload, { ...o, type: "svg" }).then(setSvg).catch(() => setSvg(""));
  }, [payload, fg]);

  const file = `wifi-${ssid.replace(/[^\w-]+/g, "-").slice(0, 40) || "qr"}`;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[1fr_340px]">
      <div className="space-y-4">
        <Panel className="grid items-end gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Input label={t.ssid} value={ssid} onChange={(e) => setSsid(e.target.value)} placeholder={t.ssidPlaceholder} dir="auto" autoComplete="off" />
          </div>
          <Select
            label={t.security}
            value={sec}
            onChange={(v) => setSec(v as Sec)}
            containerClassName="w-full"
            options={[
              { value: "WPA", label: "WPA / WPA2 / WPA3" },
              { value: "WEP", label: "WEP" },
              { value: "nopass", label: t.open },
            ]}
          />
          {sec !== "nopass" ? (
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <Input label={t.password} type={show ? "text" : "password"} value={pass} onChange={(e) => setPass(e.target.value)} dir="ltr" autoComplete="off" />
              </div>
              <IconButton label={show ? t.hide : t.show} variant="secondary" onClick={() => setShow(!show)} className="mb-0.5">
                {show ? <EyeOff size={16} /> : <Eye size={16} />}
              </IconButton>
            </div>
          ) : (
            <div className="hidden sm:block" />
          )}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 sm:col-span-2">
            <Check label={t.hidden} v={hidden} set={setHidden} />
            <label className="inline-flex items-center gap-2 text-sm text-text-primary">
              <input type="color" className="color-input w-12" value={fg} onChange={(e) => setFg(e.target.value)} aria-label={t.color} />
              {t.color}
            </label>
          </div>
        </Panel>
        <ErrorText msg={weak} />
        <p className="text-sm text-text-tertiary">{t.howTo}</p>
      </div>
      <Panel className="flex flex-col items-center gap-3">
        <div className="relative aspect-square w-full max-w-72">
          {png ? <img src={png} alt={t.qrAlt} className={`h-full w-full rounded-lg ${ssid ? "" : "opacity-15 blur-[1px]"}`} /> : <div className="h-full w-full rounded-lg bg-surface-section" />}
          {!ssid && <div className="absolute inset-0 grid place-items-center p-6"><p className="rounded-xl border border-border bg-surface-card px-3 py-2 text-center text-sm font-medium text-text-secondary shadow-xs">{t.empty}</p></div>}
        </div>
        {ssid && <p className="w-full truncate text-center text-sm font-medium text-text-primary" dir="auto">{ssid}</p>}
        <div className="grid w-full grid-cols-3 gap-2">
          <Button size="sm" variant="primary" className="gap-1" disabled={!png || !ssid} onClick={() => fetch(png).then((r) => r.blob()).then((b) => download(b, `${file}.png`))}>
            <Download size={15} aria-hidden="true" />
            PNG
          </Button>
          <Button size="sm" variant="secondary" className="gap-1" disabled={!svg || !ssid} onClick={() => download(svg, `${file}.svg`, "image/svg+xml")}>
            <Download size={15} aria-hidden="true" />
            SVG
          </Button>
          <Button size="sm" variant="secondary" disabled={!png || !ssid} onClick={async () => download(await card(png, t.cardTitle, ssid, sec === "nopass" ? "" : pass, t.password), `${file}-card.png`)}>
            {t.card}
          </Button>
        </div>
      </Panel>
    </div>
  );
}

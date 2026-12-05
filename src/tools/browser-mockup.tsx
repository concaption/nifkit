"use client";
import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { Check, MoreOptions, Segmented, type ToolProps } from "./kit";
import Studio from "./_image-2/Studio";
import { browserFrame, withBackdrop } from "./_image-2/mockup";
import { useBackdrop } from "./_image-2/backdrop";

export default function BrowserMockup({ t, c }: ToolProps) {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [url, setUrl] = useState("example.com");
  const [showUrl, setShowUrl] = useState(true);
  const [colorDots, setColorDots] = useState(true);
  const [b, backdrop] = useBackdrop(t);
  return (
    <Studio
      t={t}
      c={c}
      suffix="browser"
      sample="screen"
      deps={[theme, url, showUrl, colorDots, b]}
      draw={(s) => withBackdrop(browserFrame(s.cv, { theme, url, showUrl, colorDots }), b)}
      controls={
        <>
          <div>
            <span className="label">{t.theme}</span>
            <Segmented label={t.theme} value={theme} onChange={setTheme} options={[{ value: "light", label: t.light }, { value: "dark", label: t.dark }]} />
          </div>
          <div className="min-w-56 flex-1">
            <Input label={t.url} value={url} onChange={(e) => setUrl(e.target.value)} dir="ltr" disabled={!showUrl} />
          </div>
          {backdrop}
          <MoreOptions c={c} className="w-full">
            <Check label={t.showUrl} v={showUrl} set={setShowUrl} />
            <Check label={t.colorDots} v={colorDots} set={setColorDots} />
          </MoreOptions>
        </>
      }
    />
  );
}

"use client";
import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { Check, MoreOptions, Segmented, type ToolProps } from "./kit";
import Studio from "./_image-2/Studio";
import { macFrame, withBackdrop } from "./_image-2/mockup";
import { useBackdrop } from "./_image-2/backdrop";

export default function MacosWindowFrame({ t, c }: ToolProps) {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [title, setTitle] = useState("");
  const [showBar, setShowBar] = useState(true);
  const [b, backdrop] = useBackdrop(t, { c1: "#a5b4fc", c2: "#5eead4" });
  return (
    <Studio
      t={t}
      c={c}
      suffix="macos"
      sample="screen"
      deps={[theme, title, showBar, b]}
      draw={(s) => withBackdrop(macFrame(s.cv, { theme, title, showBar }), b)}
      controls={
        <>
          <div>
            <span className="label">{t.theme}</span>
            <Segmented label={t.theme} value={theme} onChange={setTheme} options={[{ value: "light", label: t.light }, { value: "dark", label: t.dark }]} />
          </div>
          <div className="min-w-56 flex-1">
            <Input label={t.windowTitle} value={title} onChange={(e) => setTitle(e.target.value)} dir="auto" disabled={!showBar} />
          </div>
          {backdrop}
          <MoreOptions c={c} className="w-full">
            <Check label={t.titleBar} v={showBar} set={setShowBar} />
          </MoreOptions>
        </>
      }
    />
  );
}

"use client";
import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { Segmented, type ToolProps } from "./kit";
import Studio from "./_image-2/Studio";
import { windowsFrame, withBackdrop } from "./_image-2/mockup";
import { useBackdrop } from "./_image-2/backdrop";

export default function WindowsWindowFrame({ t, c }: ToolProps) {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [title, setTitle] = useState(t.untitled);
  const [b, backdrop] = useBackdrop(t, { c1: "#60a5fa", c2: "#1e3a8a" });
  return (
    <Studio
      t={t}
      c={c}
      suffix="windows"
      sample="screen"
      deps={[theme, title, b]}
      draw={(s) => withBackdrop(windowsFrame(s.cv, { theme, title }), b)}
      controls={
        <>
          <div>
            <span className="label">{t.theme}</span>
            <Segmented label={t.theme} value={theme} onChange={setTheme} options={[{ value: "light", label: t.light }, { value: "dark", label: t.dark }]} />
          </div>
          <div className="min-w-56 flex-1">
            <Input label={t.windowTitle} value={title} onChange={(e) => setTitle(e.target.value)} dir="auto" />
          </div>
          {backdrop}
        </>
      }
    />
  );
}

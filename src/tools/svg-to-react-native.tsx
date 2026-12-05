"use client";
import { useState } from "react";
import { Check, Segmented, fmt, type ToolProps } from "./kit";
import { NoSvgError, svgToReactNative } from "./_codegen/svgjsx";
import { SVG_SAMPLE } from "./_codegen/svgsample";
import { SvgPreview } from "./_codegen/svgpreview";
import { CodeIO, TextOpt } from "./_codegen/ui";

export default function SvgToReactNative({ t, c }: ToolProps) {
  const [name, setName] = useState("BellIcon");
  const [ts, setTs] = useState(true);
  const [spread, setSpread] = useState(true);
  const [currentColor, setCurrentColor] = useState(true);
  const [clean, setClean] = useState(true);
  const [memo, setMemo] = useState(false);
  const [exportStyle, setExportStyle] = useState<"default" | "named">("default");
  return (
    <CodeIO
      t={t}
      c={c}
      sample={SVG_SAMPLE}
      accept=".svg,image/svg+xml"
      inputLabel="SVG"
      outputLabel="react-native-svg"
      outName={() => `${name || "Icon"}.${ts ? "tsx" : "jsx"}`}
      deps={[name, ts, spread, currentColor, clean, memo, exportStyle]}
      transform={(s) => {
        try {
          const r = svgToReactNative(s, { name, ts, spread, em: false, currentColor, clean, memo, exportStyle, indent: "  " });
          const notes: string[] = [];
          if (r.dropped.length) notes.push(fmt(t.droppedTags, { tags: r.dropped.map((x) => `<${x}>`).join(", ") }));
          if (r.droppedAttrs.length) notes.push(t.droppedClass);
          return { code: r.code, notes };
        } catch (e) {
          throw e instanceof NoSvgError ? new Error(t.noSvg) : e;
        }
      }}
      below={(_, input) => <SvgPreview svg={input} label={t.preview} />}
      controls={
        <>
          <TextOpt label={t.componentName} value={name} onChange={setName} />
          <Segmented label={t.exportStyle} showLabel value={exportStyle} onChange={setExportStyle} options={[{ value: "default", label: "export default" }, { value: "named", label: "export" }]} />
          <Check label="TypeScript" v={ts} set={setTs} />
          <Check label={t.spread} v={spread} set={setSpread} />
          <Check label={t.currentColor} v={currentColor} set={setCurrentColor} />
          <Check label={t.clean} v={clean} set={setClean} />
          <Check label="memo()" v={memo} set={setMemo} />
        </>
      }
    />
  );
}

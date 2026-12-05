"use client";
import { useState } from "react";
import { Check, Segmented, type ToolProps } from "./kit";
import { CodeIO, SelectOpt } from "./_codegen/ui";

const SAMPLE = `import type { ReactNode } from "react";
import { useState } from "react";

export enum Status {
  Idle = "idle",
  Loading = "loading",
}

interface Props {
  title: string;
  children?: ReactNode;
  onToggle?: (open: boolean) => void;
}

export function Panel({ title, children, onToggle }: Props) {
  const [open, setOpen] = useState<boolean>(false);
  const toggle = (): void => {
    setOpen((o) => !o);
    onToggle?.(!open);
  };
  return (
    <section>
      <button onClick={toggle}>{title}</button>
      {open && children}
    </section>
  );
}

export const sum = <T extends number>(xs: T[]): number => xs.reduce((a, b) => a + b, 0);
`;

type Sucrase = typeof import("sucrase");
let sucrasePromise: Promise<Sucrase> | null = null;

export default function TypescriptToJavascript({ t, c }: ToolProps) {
  const [jsx, setJsx] = useState<"preserve" | "automatic" | "classic">("preserve");
  const [modules, setModules] = useState<"esm" | "cjs">("esm");
  const [format, setFormat] = useState(true);
  const [keepImports, setKeepImports] = useState(false);
  return (
    <CodeIO
      t={t}
      c={c}
      sample={SAMPLE}
      accept=".ts,.tsx,.mts,.cts,text/plain"
      inputLabel="TypeScript"
      outputLabel="JavaScript"
      outName={(b) => `${b ?? "index"}.${jsx === "preserve" ? "jsx" : "js"}`}
      loadingNote={t.loading}
      deps={[jsx, modules, format, keepImports]}
      transform={async (s) => {
        sucrasePromise ??= import("sucrase");
        const { transform } = await sucrasePromise;
        let code: string;
        try {
          const transforms: ("typescript" | "jsx" | "imports")[] = ["typescript", "jsx"];
          if (modules === "cjs") transforms.push("imports");
          code = transform(s, { transforms, jsxRuntime: jsx, production: true, keepUnusedImports: keepImports, disableESTransforms: true, filePath: "input.tsx" }).code;
        } catch (e) {
          throw new Error(e instanceof Error ? e.message : String(e));
        }
        if (!format) return code;
        try {
          const [prettier, babel, estree] = await Promise.all([import("prettier/standalone"), import("prettier/plugins/babel"), import("prettier/plugins/estree")]);
          return await prettier.format(code, { parser: "babel", plugins: [babel, estree] as never[], printWidth: 100 });
        } catch {
          return code;
        }
      }}
      controls={
        <>
          <SelectOpt label="JSX" value={jsx} onChange={setJsx} options={[{ value: "preserve", label: t.jsxPreserve }, { value: "automatic", label: t.jsxAutomatic }, { value: "classic", label: t.jsxClassic }]} className="w-56" />
          <Segmented label={t.modules} showLabel value={modules} onChange={setModules} options={[{ value: "esm", label: "ES modules" }, { value: "cjs", label: "CommonJS" }]} />
          <Check label={t.format} v={format} set={setFormat} />
          <Check label={t.keepImports} v={keepImports} set={setKeepImports} />
        </>
      }
    />
  );
}

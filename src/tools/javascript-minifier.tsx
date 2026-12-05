"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { CodeFormatter } from "./_dev-format/CodeFormatter";
import { Check, MoreOptions, type ToolProps } from "./kit";

const SAMPLE = `/*! my-lib v1.2.0 | MIT License */
// Debounce: run fn once the calls stop for "wait" milliseconds.
export function debounce(callback, waitMilliseconds = 200) {
  let timeoutHandle = null;
  return function debounced(...args) {
    if (timeoutHandle !== null) {
      clearTimeout(timeoutHandle);
    }
    timeoutHandle = setTimeout(() => {
      timeoutHandle = null;
      callback.apply(this, args);
    }, waitMilliseconds);
  };
}

const DEBUG = false;
export function formatPrice(amountInCents, currencyCode = "USD") {
  if (DEBUG) {
    console.log("formatting", amountInCents);
  }
  const formatter = new Intl.NumberFormat("en-US", { style: "currency", currency: currencyCode });
  return formatter.format(amountInCents / 100);
}
`;

type Comments = "none" | "license" | "all";

export default function JavascriptMinifier({ t, c }: ToolProps) {
  const [mangle, setMangle] = useState(true);
  const [compress, setCompress] = useState(true);
  const [comments, setComments] = useState<Comments>("license");
  const [module, setModule] = useState(true);
  const [toplevel, setToplevel] = useState(false);
  const [dropConsole, setDropConsole] = useState(false);
  const [keepNames, setKeepNames] = useState(false);
  const [ecma, setEcma] = useState("2020");
  const [passes, setPasses] = useState("1");
  return (
    <CodeFormatter
      t={t}
      c={c}
      accept=".js,.mjs,.cjs,text/javascript,application/javascript"
      sample={SAMPLE}
      outName="script.min.js"
      minify
      deps={[mangle, compress, comments, module, toplevel, dropConsole, keepNames, ecma, passes]}
      run={async (src) => {
        const { minify } = await import("terser");
        const res = await minify(src, {
          module,
          toplevel,
          ecma: Number(ecma) as 2020,
          keep_fnames: keepNames,
          keep_classnames: keepNames,
          compress: compress ? { drop_console: dropConsole, passes: Number(passes) } : false,
          mangle: mangle ? { toplevel } : false,
          format: { comments: comments === "all" ? "all" : comments === "license" ? "some" : false },
        });
        return res.code ?? "";
      }}
      controls={
        <div className="flex w-full flex-col gap-3">
          <div className="flex flex-wrap items-end gap-4">
            <Check label={t.compress} v={compress} set={setCompress} />
            <Check label={t.mangle} v={mangle} set={setMangle} />
            <Select
              label={t.comments}
              containerClassName="w-48"
              value={comments}
              onChange={(v) => setComments(v as Comments)}
              options={[
                { value: "license", label: t.commentsLicense },
                { value: "none", label: t.commentsNone },
                { value: "all", label: t.commentsAll },
              ]}
            />
            <Check label={t.dropConsole} v={dropConsole} set={setDropConsole} disabled={!compress} />
          </div>
          <MoreOptions c={c}>
            <Select label={t.ecma} containerClassName="w-36" value={ecma} onChange={setEcma} options={["5", "2015", "2017", "2020"].map((v) => ({ value: v, label: v === "5" ? "ES5" : `ES${v}` }))} />
            <Select label={t.passes} containerClassName="w-28" value={passes} onChange={setPasses} options={["1", "2", "3"].map((v) => ({ value: v, label: v }))} />
            <Check label={t.module} v={module} set={setModule} />
            <Check label={t.toplevel} v={toplevel} set={setToplevel} />
            <Check label={t.keepNames} v={keepNames} set={setKeepNames} />
          </MoreOptions>
        </div>
      }
      engine={t.engine}
    />
  );
}

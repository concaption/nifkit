"use client";
import { useState } from "react";
import { CodeFormatter } from "./_dev-format/CodeFormatter";
import { JsControls, prettierJsOptions, useJsOpts } from "./_dev-format/controls";
import { prettierFormat } from "./_dev-format/engines";
import { Segmented, type ToolProps } from "./kit";

const SAMPLE = `import {useState} from 'react'
export default function TodoList({items,onToggle}){const [filter,setFilter]=useState('all')
const visible=items.filter(i=>filter==='all'||(filter==='done'?i.done:!i.done))
return <section className="todos"><header><h2>Todos ({visible.length})</h2><select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All</option><option value="done">Done</option><option value="open">Open</option></select></header>
<ul>{visible.map(item=><li key={item.id} className={item.done?'done':''} onClick={()=>onToggle(item.id)}>{item.title}</li>)}</ul></section>}
`;

export default function JsxFormatter({ t, c }: ToolProps) {
  const [o, setO] = useJsOpts();
  const [lang, setLang] = useState<"jsx" | "tsx">("jsx");
  return (
    <CodeFormatter
      t={t}
      c={c}
      accept=".jsx,.tsx,.js,.ts"
      sample={SAMPLE}
      outName={lang === "tsx" ? "Component.tsx" : "Component.jsx"}
      deps={[o, lang]}
      run={(src) => (lang === "tsx" ? prettierFormat(src, "typescript", ["typescript", "estree"], prettierJsOptions(o)) : prettierFormat(src, "babel", ["babel", "estree"], prettierJsOptions(o)))}
      controls={
        <div className="flex w-full flex-col gap-3">
          <Segmented label={t.language} showLabel value={lang} onChange={setLang} options={[{ value: "jsx", label: "JSX" }, { value: "tsx", label: "TSX" }]} />
          <JsControls t={t} c={c} o={o} set={setO} jsx />
        </div>
      }
      engine={t.engine}
    />
  );
}

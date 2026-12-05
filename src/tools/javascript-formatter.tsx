"use client";
import { CodeFormatter } from "./_dev-format/CodeFormatter";
import { JsControls, prettierJsOptions, useJsOpts } from "./_dev-format/controls";
import { prettierFormat } from "./_dev-format/engines";
import { type ToolProps } from "./kit";

const SAMPLE = `import {readFile} from 'node:fs/promises'
const config={retries:3,timeout:5000,endpoints:["https://api.example.com/v1","https://backup.example.com/v1"]}
async function load(path){const raw=await readFile(path,'utf8');return raw.split('\\n').filter(line=>line.trim()).map((line,i)=>({line:i+1,text:line}))}
export default class Queue{#items=[];push(item){this.#items.push(item);return this}
get size(){return this.#items.length}}
`;

export default function JavascriptFormatter({ t, c }: ToolProps) {
  const [o, setO] = useJsOpts();
  return (
    <CodeFormatter
      t={t}
      c={c}
      accept=".js,.mjs,.cjs,.jsx,text/javascript,application/javascript"
      sample={SAMPLE}
      outName="script.js"
      deps={[o]}
      run={(src) => prettierFormat(src, "babel", ["babel", "estree"], prettierJsOptions(o))}
      controls={<JsControls t={t} c={c} o={o} set={setO} />}
      engine={t.engine}
    />
  );
}

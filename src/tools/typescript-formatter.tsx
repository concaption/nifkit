"use client";
import { CodeFormatter } from "./_dev-format/CodeFormatter";
import { JsControls, prettierJsOptions, useJsOpts } from "./_dev-format/controls";
import { prettierFormat } from "./_dev-format/engines";
import { type ToolProps } from "./kit";

const SAMPLE = `interface User{id:number;name:string;email?:string;roles:Array<'admin'|'editor'|'viewer'>}
type Result<T,E=Error>={ok:true;value:T}|{ok:false;error:E}
export async function fetchUser(id:number):Promise<Result<User>>{try{const res=await fetch(\`/api/users/\${id}\`);if(!res.ok)return{ok:false,error:new Error(res.statusText)};return{ok:true,value:await res.json() as User}}catch(e){return{ok:false,error:e as Error}}}
enum Status{Active="active",Disabled="disabled"}
export const isAdmin=(u:User):boolean=>u.roles.includes('admin')
`;

export default function TypescriptFormatter({ t, c }: ToolProps) {
  const [o, setO] = useJsOpts();
  return (
    <CodeFormatter
      t={t}
      c={c}
      accept=".ts,.mts,.cts,.tsx,.d.ts,text/typescript,application/typescript"
      sample={SAMPLE}
      outName="index.ts"
      deps={[o]}
      run={(src) => prettierFormat(src, "typescript", ["typescript", "estree"], prettierJsOptions(o))}
      controls={<JsControls t={t} c={c} o={o} set={setO} />}
      engine={t.engine}
    />
  );
}

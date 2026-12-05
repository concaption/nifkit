"use client";
import { CodeFormatter } from "./_dev-format/CodeFormatter";
import { engineError, gofmt } from "./_dev-format/engines";
import { type ToolProps } from "./kit";

const SAMPLE = `package main
import ("fmt";"net/http";"encoding/json")
type User struct{ID int \`json:"id"\`
Name string \`json:"name"\`
Email string \`json:"email,omitempty"\`}
func handler(w http.ResponseWriter,r *http.Request){
users:=[]User{{ID:1,Name:"Ada"},{ID:2,Name:"Linus",Email:"linus@example.com"}}
w.Header().Set("Content-Type","application/json")
if err:=json.NewEncoder(w).Encode(users);err!=nil{http.Error(w,err.Error(),500);return}}
func main(){http.HandleFunc("/users",handler)
fmt.Println("listening on :8080")
http.ListenAndServe(":8080",nil)}
`;

export default function GoFormatter({ t, c }: ToolProps) {
  return (
    <CodeFormatter
      t={t}
      c={c}
      accept=".go,text/x-go"
      sample={SAMPLE}
      outName="main.go"
      deps={[]}
      run={async (src) => {
        try {
          return await gofmt(src);
        } catch (e) {
          throw engineError(e);
        }
      }}
      controls={<p className="text-sm text-text-secondary">{t.noOptions}</p>}
      engine={t.engine}
    />
  );
}

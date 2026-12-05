"use client";
import { useState } from "react";
import { Check, Segmented, type ToolProps } from "./kit";
import { CodeIO } from "./_codegen/ui";
import { FETCH_SAMPLE, fetchToCurl, type CurlShell } from "./_codegen/fetchcurl";

export default function FetchToCurl({ t, c }: ToolProps) {
  const [shell, setShell] = useState<CurlShell>("bash");
  const [multiline, setMultiline] = useState(true);
  const [longFlags, setLongFlags] = useState(false);
  const [compressed, setCompressed] = useState(false);
  const [location, setLocation] = useState(true);
  const [silent, setSilent] = useState(false);
  return (
    <CodeIO
      t={t}
      c={c}
      sample={FETCH_SAMPLE}
      accept=".js,.mjs,.cjs,.ts,.jsx,.tsx,text/javascript,text/plain"
      inputLabel={t.inputLabel}
      outputLabel="curl"
      outName={(b) => `${b ?? "request"}.${shell === "powershell" ? "ps1" : shell === "cmd" ? "cmd" : "sh"}`}
      deps={[shell, multiline, longFlags, compressed, location, silent]}
      transform={(s) => {
        if (!s.trim()) return "";
        const r = fetchToCurl(s, { shell, multiline, longFlags, compressed, location, silent });
        if (!r.count) throw new Error(t.noFetch);
        const notes = r.notes.map((n) => `${r.count > 1 ? `${t.call.replace("{n}", String(n.call))}: ` : ""}${t[`note_${n.code}`].replace("{detail}", n.detail)}`);
        if (shell === "powershell") notes.push(t.psNote);
        return { code: r.code, notes };
      }}
      controls={
        <>
          <Segmented label={t.shell} showLabel value={shell} onChange={setShell} options={[{ value: "bash", label: "Bash / zsh" }, { value: "cmd", label: "cmd.exe" }, { value: "powershell", label: "PowerShell" }]} />
          <Check label={t.multiline} v={multiline} set={setMultiline} />
          <Check label={t.longFlags} v={longFlags} set={setLongFlags} />
          <Check label={t.location} v={location} set={setLocation} />
          <Check label={t.compressed} v={compressed} set={setCompressed} />
          <Check label={t.silent} v={silent} set={setSilent} />
        </>
      }
    />
  );
}

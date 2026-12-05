"use client";
import { useState } from "react";
import { CodeFormatter } from "./_dev-format/CodeFormatter";
import { IndentSelect, type Indent } from "./_dev-format/controls";
import { engineError, shfmt } from "./_dev-format/engines";
import { Check, MoreOptions, Segmented, type ToolProps } from "./kit";

const SAMPLE = `#!/usr/bin/env bash
set -euo pipefail
BACKUP_DIR=\${1:-/var/backups}
log(){ echo "[$(date +%H:%M:%S)] $*" >&2; }
if [ ! -d "$BACKUP_DIR" ];then mkdir -p "$BACKUP_DIR";fi
for db in app analytics;do
log "dumping $db"
pg_dump "$db" | gzip > "$BACKUP_DIR/$db-$(date +%F).sql.gz" || { log "failed: $db"; exit 1; }
done
case "\${2:-}" in
  --prune) find "$BACKUP_DIR" -name '*.gz' -mtime +7 -delete;;
  *) log "keeping old backups";;
esac
`;

export default function ShellFormatter({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"format" | "minify">("format");
  const [indent, setIndent] = useState<Indent>("2");
  const [caseIndent, setCaseIndent] = useState(true);
  const [binaryNext, setBinaryNext] = useState(false);
  const [spaceRedirects, setSpaceRedirects] = useState(false);
  const [funcNext, setFuncNext] = useState(false);
  const [simplify, setSimplify] = useState(false);
  return (
    <CodeFormatter
      t={t}
      c={c}
      accept=".sh,.bash,.zsh,.ksh,.mksh,.bats,.command,application/x-sh,text/x-shellscript"
      sample={SAMPLE}
      outName={mode === "minify" ? "script.min.sh" : "script.sh"}
      minify={mode === "minify"}
      deps={[mode, indent, caseIndent, binaryNext, spaceRedirects, funcNext, simplify]}
      run={async (src) => {
        try {
          return await shfmt(src, "script.sh", {
            indent: indent === "tab" ? 0 : Number(indent),
            switchCaseIndent: caseIndent,
            binaryNextLine: binaryNext,
            spaceRedirects,
            funcNextLine: funcNext,
            simplify,
            minify: mode === "minify",
          });
        } catch (e) {
          throw engineError(e);
        }
      }}
      controls={
        <div className="flex w-full flex-col gap-3">
          <div className="flex flex-wrap items-end gap-4">
            <Segmented label={t.mode} showLabel value={mode} onChange={setMode} options={[{ value: "format", label: t.format }, { value: "minify", label: t.minify }]} />
            {mode === "format" && <IndentSelect t={t} value={indent} onChange={setIndent} />}
            {mode === "format" && <Check label={t.caseIndent} v={caseIndent} set={setCaseIndent} />}
            <Check label={t.simplify} v={simplify} set={setSimplify} />
          </div>
          {mode === "format" && (
            <MoreOptions c={c}>
              <Check label={t.binaryNext} v={binaryNext} set={setBinaryNext} />
              <Check label={t.spaceRedirects} v={spaceRedirects} set={setSpaceRedirects} />
              <Check label={t.funcNext} v={funcNext} set={setFuncNext} />
            </MoreOptions>
          )}
        </div>
      }
      engine={t.engine}
    />
  );
}

"use client";
import { useDeferredValue, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Check, Controls, CopyButton, DownloadButton, ErrorText, MoreOptions, PaneHeader, fmt, type ToolProps } from "./kit";
import { TextInput } from "./_text/TextInput";

const EXAMPLE = "Our favourite colour is blue.\nThe colour of the sky changes at sunset.\nPick any colour you like, or mix two colours.";

export default function FindReplace({ t, c }: ToolProps) {
  // Opens on a worked example, so the replace result is visible before anything is typed.
  const [text, setText] = useState(EXAMPLE);
  const [find, setFind] = useState("colour");
  const [rep, setRep] = useState("color");
  const [regex, setRegex] = useState(false);
  const [ci, setCi] = useState(false);
  const [whole, setWhole] = useState(false);
  const [multi, setMulti] = useState(false);
  const src = useDeferredValue(text);

  let re: RegExp | null = null;
  let err: string | null = null;
  if (find) {
    try {
      let pattern = regex ? find : find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (whole) pattern = `(?<![\\p{L}\\p{N}_])(?:${pattern})(?![\\p{L}\\p{N}_])`;
      re = new RegExp(pattern, "g" + (whole || /\\[pPu]\{/.test(find) ? "u" : "") + (ci ? "i" : "") + (regex && multi ? "m" : ""));
    } catch (e) {
      err = e instanceof Error ? e.message : String(e);
    }
  }
  const replacement = regex ? rep.replace(/\\n/g, "\n").replace(/\\t/g, "\t") : rep.replace(/\$/g, "$$$$");
  const count = re ? (src.match(re) ?? []).length : 0;
  const out = re ? src.replace(re, replacement) : src;

  return (
    <div className="space-y-4">
      <Controls>
        <div className="min-w-40 flex-1">
          <Input label={t.find} className="font-mono" value={find} onChange={(e) => setFind(e.target.value)} dir="auto" />
        </div>
        <div className="min-w-40 flex-1">
          <Input label={t.replaceWith} className="font-mono" value={rep} onChange={(e) => setRep(e.target.value)} dir="auto" />
        </div>
        <Check label={t.ignoreCase} v={ci} set={setCi} />
        <Check label={t.wholeWord} v={whole} set={setWhole} />
        <MoreOptions c={c} defaultOpen={regex} className="basis-full">
          <Check label={t.useRegex} v={regex} set={setRegex} />
          {regex && <Check label={t.multiline} v={multi} set={setMulti} />}
        </MoreOptions>
      </Controls>
      <ErrorText msg={err && fmt(t.badRegex, { msg: err })} />
      {regex && <p className="text-xs text-text-tertiary">{t.regexHint}</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        <TextInput
          id="fr-in"
          value={text}
          set={(v) => {
            setText(v);
            if (v === EXAMPLE && !find) {
              setFind("colour");
              setRep("color");
            }
          }}
          c={c}
          openLabel={t.openFile}
          example={EXAMPLE}
          exampleLabel={t.example}
          mono
        />
        <div className="min-w-0">
          <PaneHeader label={c.output}>
            {find && !err && <Badge variant={count ? "brand" : "default"} aria-live="polite">{fmt(t.matches, { n: count })}</Badge>}
            <Button type="button" size="sm" variant="secondary" disabled={!count} onClick={() => setText(out)}>
              {t.apply}
            </Button>
            <DownloadButton data={out} filename="replaced.txt" c={c} />
            <CopyButton text={out} c={c} />
          </PaneHeader>
          <textarea className="code-field bg-surface-section" value={out} readOnly spellCheck={false} dir="auto" aria-label={c.output} />
        </div>
      </div>
    </div>
  );
}

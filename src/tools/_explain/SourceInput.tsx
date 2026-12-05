"use client";
// File drop plus an always-visible paste box, shared by the HAR, OpenAPI and Postman viewers. The textarea stays
// mounted so the home page's paste-anything handoff can find and fill it.
import { Button } from "@/components/ui/Button";
import { FileDrop, PaneHeader, type Common } from "../kit";

export function SourceInput({ id, text, setText, name, setName, accept, c, hint, pasteLabel, placeholder, sample, loaded }: { id: string; text: string; setText: (s: string) => void; name: string; setName: (s: string) => void; accept: string; c: Common; hint: string; pasteLabel: string; placeholder: string; sample: () => File[]; loaded: boolean }) {
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <FileDrop
        accept={accept}
        onFiles={async (f) => {
          setName(f[0].name);
          setText(await f[0].text());
        }}
        c={c}
        hint={hint}
        compact={loaded}
        sample={sample}
      />
      <div className="min-w-0">
        <PaneHeader
          label={
            <>
              {pasteLabel}
              {name && <span className="ms-2 font-normal text-text-tertiary" dir="auto">{name}</span>}
            </>
          }
          htmlFor={id}
        >
          <Button type="button" size="sm" variant="ghost" disabled={!text} onClick={() => { setName(""); setText(""); }}>
            {c.clear}
          </Button>
        </PaneHeader>
        <textarea
          id={id}
          className="code-field min-h-28"
          rows={loaded ? 4 : 7}
          dir="ltr"
          spellCheck={false}
          value={text.length > 200_000 ? text.slice(0, 200_000) : text}
          readOnly={text.length > 200_000}
          onChange={(e) => {
            setName("");
            setText(e.target.value);
          }}
          placeholder={placeholder}
        />
      </div>
    </div>
  );
}

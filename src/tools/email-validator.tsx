"use client";
import { useCallback, useState } from "react";
import { Check, Controls, fmt, type ToolProps } from "./kit";
import { ListValidator, type ListRow } from "./_dev-validate/ui";
import { checkEmail } from "./_dev-validate/email";

const SPLIT = /[\r\n,;]+/;
const SAMPLE = `jane.doe@example.com
John Smith <john@company.co.uk>
info@acme.io
sam@gmial.com
broken.email@
two@@at.com
someone@mailinator.com
.dot@start.com
JANE.DOE@example.com
user+tag@sub.domain.org`;

export default function EmailValidator({ t, c }: ToolProps) {
  const [dupes, setDupes] = useState(true);
  const [flagDisposable, setFlagDisposable] = useState(true);
  const [flagRole, setFlagRole] = useState(false);
  const validate = useCallback(
    (entry: string): ListRow => {
      const r = checkEmail(entry);
      const notes: string[] = [];
      if (r.ok && r.code) notes.push(t[r.code]);
      if (r.typo) notes.push(fmt(t.e_typo, { d: r.typo }));
      if (r.disposable && flagDisposable) notes.push(t.e_disposable);
      if (r.role && flagRole) notes.push(t.e_role);
      const reason = r.ok ? notes.join(" ") : t[r.code ?? ""] ?? "";
      return {
        input: r.address,
        ok: r.ok,
        warn: r.ok && notes.length > 0,
        reason: reason || undefined,
        cells: [r.local, r.domain],
        details: [
          [t.local, r.local],
          [t.domain, r.domain],
          [t.disposable, r.disposable ? t.yes : t.no],
          [t.roleCol, r.role ? t.yes : t.no],
          [t.suggestion, r.typo ? `${r.local}@${r.typo}` : ""],
        ],
      };
    },
    [t, flagDisposable, flagRole],
  );
  const post = useCallback(
    (rows: ListRow[]) => {
      if (!dupes) return rows;
      const seen = new Map<string, number>();
      return rows.map((r, i) => {
        const k = r.input.toLowerCase();
        if (seen.has(k)) return { ...r, warn: true, reason: [r.reason, fmt(t.e_dupe, { n: seen.get(k)! + 1 })].filter(Boolean).join(" ") };
        seen.set(k, i);
        return r;
      });
    },
    [dupes, t],
  );
  return (
    <ListValidator
      t={t}
      c={c}
      id="email-validator-in"
      sample={SAMPLE}
      validate={validate}
      post={post}
      split={SPLIT}
      headers={[t.local, t.domain]}
      filename="emails"
      placeholder={t.placeholder}
      controls={
        <Controls>
          <Check label={t.optDupes} v={dupes} set={setDupes} />
          <Check label={t.optDisposable} v={flagDisposable} set={setFlagDisposable} />
          <Check label={t.optRole} v={flagRole} set={setFlagRole} />
          <p className="basis-full text-xs text-text-tertiary">{t.note}</p>
        </Controls>
      }
    />
  );
}

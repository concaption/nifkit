"use client";
import { useMemo } from "react";
import { KEYWORDS, tokenize } from "./sql";

const CLS: Record<string, string> = {
  comment: "text-text-muted italic",
  string: "text-semantic-success",
  number: "text-semantic-warning",
  ident: "text-text-primary",
  param: "text-brand-primary",
  punct: "text-text-secondary",
};

/** SQL with simple token colouring (theme tokens only). */
export function SqlHighlight({ sql }: { sql: string }) {
  const toks = useMemo(() => (sql.length > 300_000 ? null : tokenize(sql)), [sql]);
  if (!toks) return <>{sql}</>;
  return (
    <>
      {toks.map((t, i) =>
        t.k === "ws" ? (
          t.s
        ) : t.k === "word" ? (
          <span key={i} className={KEYWORDS.has(t.s.toLowerCase()) ? "font-semibold text-brand-primary" : "text-text-primary"}>
            {t.s}
          </span>
        ) : (
          <span key={i} className={CLS[t.k]}>
            {t.s}
          </span>
        ),
      )}
    </>
  );
}

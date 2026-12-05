import type { ReactNode } from "react";

export type Hit = { family: string; code: string; name: string; meaning: string; hint?: string; extra?: ReactNode; variant?: "error" | "warning" | "success" | "info" | "default" };

/** Split a query into tokens: hex (0x..), signed decimals, and identifiers. */
export function tokens(q: string): string[] {
  return [...new Set(q.match(/0x[0-9a-f]+|-?\d+|[A-Za-z_][\w.()-]*[A-Za-z0-9_)]/gi) ?? [])];
}

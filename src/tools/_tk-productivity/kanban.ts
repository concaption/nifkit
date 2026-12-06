// Kanban model, import (own JSON, Trello JSON) and export (Markdown, CSV). Pure logic.
import { isoDay, num, str, uid } from "./store";
import { SWATCHES } from "./Dialog";

export type Label = { id: string; name: string; color: string };
export type Card = { id: string; title: string; desc?: string; labels?: string[]; due?: string };
export type Column = { id: string; name: string; cards: Card[]; limit?: number };
export type Board = { id: string; name: string; columns: Column[]; labels: Label[] };

const COLORS = new Set<string>(SWATCHES.map((s) => s.id));

export function parseCard(v: unknown): Card | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const title = str(o.title, 300).trim();
  if (!title) return null;
  const c: Card = { id: str(o.id, 40) || uid(), title };
  const desc = str(o.desc, 5000);
  if (desc.trim()) c.desc = desc;
  if (Array.isArray(o.labels)) {
    const l = o.labels.map((x) => str(x, 40)).filter(Boolean);
    if (l.length) c.labels = l;
  }
  const due = isoDay(o.due);
  if (due) c.due = due;
  return c;
}

export function parseBoard(v: unknown): Board | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (!Array.isArray(o.columns)) return null;
  const labels: Label[] = Array.isArray(o.labels)
    ? o.labels
        .map((x) => {
          if (!x || typeof x !== "object") return null;
          const l = x as Record<string, unknown>;
          const id = str(l.id, 40);
          return id ? { id, name: str(l.name, 40), color: COLORS.has(str(l.color)) ? str(l.color) : "gray" } : null;
        })
        .filter((x): x is Label => !!x)
    : [];
  const columns: Column[] = o.columns
    .map((x) => {
      if (!x || typeof x !== "object") return null;
      const c = x as Record<string, unknown>;
      const cards = Array.isArray(c.cards) ? c.cards.map(parseCard).filter((y): y is Card => !!y) : [];
      const limit = num(c.limit);
      return { id: str(c.id, 40) || uid(), name: str(c.name, 80), cards, ...(limit > 0 ? { limit: Math.round(limit) } : {}) };
    })
    .filter((x): x is Column => !!x);
  return { id: str(o.id, 40) || uid(), name: str(o.name, 80), columns, labels };
}

/** Trello's "Export as JSON" board file: lists + cards (+ labels). Closed items are skipped. */
export function fromTrello(v: unknown): Board | null {
  if (!v || typeof v !== "object") return null;
  const o = v as { name?: unknown; lists?: unknown; cards?: unknown; labels?: unknown };
  if (!Array.isArray(o.lists) || !Array.isArray(o.cards)) return null;
  const palette: Record<string, string> = { yellow: "yellow", orange: "orange", red: "red", pink: "pink", purple: "purple", blue: "blue", sky: "blue", green: "green", lime: "green", black: "gray" };
  const labels: Label[] = (Array.isArray(o.labels) ? o.labels : [])
    .filter((l: { id?: string }) => l && l.id)
    .map((l: { id: string; name?: string; color?: string }) => ({ id: l.id, name: str(l.name, 40), color: palette[(l.color ?? "").split("_")[0]] ?? "gray" }));
  const lists = (o.lists as { id: string; name?: string; closed?: boolean; pos?: number }[]).filter((l) => l && !l.closed).sort((a, b) => (a.pos ?? 0) - (b.pos ?? 0));
  const columns: Column[] = lists.map((l) => ({
    id: uid(),
    name: str(l.name, 80),
    cards: (o.cards as { idList: string; name?: string; desc?: string; closed?: boolean; due?: string; idLabels?: string[]; pos?: number }[])
      .filter((c) => c && c.idList === l.id && !c.closed && str(c.name).trim())
      .sort((a, b) => (a.pos ?? 0) - (b.pos ?? 0))
      .map((c) => ({ id: uid(), title: str(c.name, 300), ...(str(c.desc).trim() ? { desc: str(c.desc, 5000) } : {}), ...(c.due ? { due: c.due.slice(0, 10) } : {}), ...(c.idLabels?.length ? { labels: c.idLabels } : {}) })),
  }));
  if (!columns.length) return null;
  return { id: uid(), name: str(o.name, 80) || "Trello", columns, labels };
}

export function boardToMarkdown(b: Board, title: string): string {
  const lab = (id: string) => b.labels.find((l) => l.id === id)?.name;
  const out = [`# ${title}`, ""];
  for (const col of b.columns) {
    out.push(`## ${col.name} (${col.cards.length})`, "");
    for (const c of col.cards) {
      const meta = [c.due ? `@${c.due}` : "", ...(c.labels ?? []).map((id) => (lab(id) ? `#${lab(id)!.replace(/\s+/g, "-")}` : ""))].filter(Boolean).join(" ");
      out.push(`- ${c.title}${meta ? ` ${meta}` : ""}`);
      if (c.desc?.trim()) for (const ln of c.desc.trim().split(/\r?\n/)) out.push(`  ${ln}`);
    }
    out.push("");
  }
  return out.join("\n");
}

const csvCell = (s: string) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

export function boardToCsv(b: Board, head: string[]): string {
  const lab = (id: string) => b.labels.find((l) => l.id === id)?.name ?? "";
  const rows = [head];
  for (const col of b.columns) for (const c of col.cards) rows.push([col.name, c.title, (c.labels ?? []).map(lab).filter(Boolean).join("; "), c.due ?? "", c.desc ?? ""]);
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/** Move a card to column `toCol` at index `toIdx` (index counted in the target column without the moved card). */
export function moveCard(b: Board, cardId: string, toCol: string, toIdx: number): Board {
  let card: Card | undefined;
  const without = b.columns.map((c) => {
    const i = c.cards.findIndex((x) => x.id === cardId);
    if (i < 0) return c;
    card = c.cards[i];
    return { ...c, cards: c.cards.filter((x) => x.id !== cardId) };
  });
  if (!card) return b;
  return {
    ...b,
    columns: without.map((c) => {
      if (c.id !== toCol) return c;
      const cards = [...c.cards];
      cards.splice(Math.max(0, Math.min(cards.length, toIdx)), 0, card!);
      return { ...c, cards };
    }),
  };
}

export function locate(b: Board, cardId: string): { col: number; idx: number } | null {
  for (let i = 0; i < b.columns.length; i++) {
    const j = b.columns[i].cards.findIndex((x) => x.id === cardId);
    if (j >= 0) return { col: i, idx: j };
  }
  return null;
}

export function sampleBoard(name: string, cols: [string, string, string], today: string): Board {
  const l1 = uid(), l2 = uid(), l3 = uid();
  const [y, m, d] = today.split("-").map(Number);
  const plus = (n: number) => {
    const dt = new Date(y, m - 1, d + n);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
  };
  return {
    id: uid(),
    name,
    labels: [
      { id: l1, name: "Design", color: "purple" },
      { id: l2, name: "Bug", color: "red" },
      { id: l3, name: "Writing", color: "blue" },
    ],
    columns: [
      {
        id: uid(),
        name: cols[0],
        cards: [
          { id: uid(), title: "Sketch the new landing page", labels: [l1], due: plus(3) },
          { id: uid(), title: "Write the launch announcement", labels: [l3], desc: "Short, friendly, one link." },
          { id: uid(), title: "Collect feedback from beta users" },
        ],
      },
      { id: uid(), name: cols[1], cards: [{ id: uid(), title: "Fix login button on mobile", labels: [l2], due: plus(1) }], limit: 3 },
      { id: uid(), name: cols[2], cards: [{ id: uid(), title: "Set up the project board" }] },
    ],
  };
}

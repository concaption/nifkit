"use client";
// Flashcards with SM-2 spaced repetition (flashcards tool + Start page "Flashcards due" widget).
// IndexedDB "nifkit-cards": decks {id, name, created} and cards {id, deck, front, back, created, due, interval,
// ease, reps, lapses, last?}. Reviews are due from local midnight of their day. Never leaves the browser.
import { useEffect, useState } from "react";
import { idbStore, uid } from "./idb";

export type Deck = { id: string; name: string; created: number; newPerDay?: number };
export type Card = { id: string; deck: string; front: string; back: string; created: number; due: number; interval: number; ease: number; reps: number; lapses: number; last?: number; /** First review time. */ seen?: number };
export type CardData = { decks: Deck[]; cards: Card[] };
export type Grade = 1 | 2 | 3 | 4; // again, hard, good, easy

const db = idbStore("nifkit-cards", { decks: "id", cards: "id" });
export const MAX_TEXT = 4000;
export const DEFAULT_NEW_PER_DAY = 20;

const DAY = 86400000;
export const startOfDay = (t: number) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};
export const isNew = (c: Card) => c.seen == null;
export const isDue = (c: Card, now = Date.now()) => c.due <= now;

function cleanCard(c: Partial<Card>): Card | null {
  if (!c || typeof c.id !== "string" || typeof c.deck !== "string" || typeof c.front !== "string" || typeof c.back !== "string") return null;
  const n = (v: unknown, d: number) => (Number.isFinite(v) ? Number(v) : d);
  return {
    id: c.id.slice(0, 40),
    deck: c.deck.slice(0, 40),
    front: c.front.slice(0, MAX_TEXT),
    back: c.back.slice(0, MAX_TEXT),
    created: n(c.created, Date.now()),
    due: n(c.due, 0),
    interval: Math.max(0, n(c.interval, 0)),
    ease: Math.max(1.3, Math.min(5, n(c.ease, 2.5))),
    reps: Math.max(0, Math.round(n(c.reps, 0))),
    lapses: Math.max(0, Math.round(n(c.lapses, 0))),
    ...(Number.isFinite(c.last) ? { last: Number(c.last) } : {}),
    ...(Number.isFinite(c.seen) ? { seen: Number(c.seen) } : Number.isFinite(c.last) ? { seen: Number(c.last) } : {}),
  };
}
const cleanDeck = (d: Partial<Deck>): Deck | null =>
  d && typeof d.id === "string" && typeof d.name === "string"
    ? { id: d.id.slice(0, 40), name: d.name.trim().slice(0, 80) || "Deck", created: Number.isFinite(d.created) ? Number(d.created) : Date.now(), ...(Number.isFinite(d.newPerDay) ? { newPerDay: Math.max(0, Math.min(999, Math.round(Number(d.newPerDay)))) } : {}) }
    : null;

export async function loadCards(): Promise<CardData> {
  const [ds, cs] = await Promise.all([db.all<Deck>("decks"), db.all<Card>("cards")]).catch(() => [[], []] as [Deck[], Card[]]);
  const decks = ds.map(cleanDeck).filter((d): d is Deck => !!d).sort((a, b) => a.created - b.created);
  const ids = new Set(decks.map((d) => d.id));
  const cards = cs.map(cleanCard).filter((c): c is Card => !!c && ids.has(c.deck)).sort((a, b) => a.created - b.created);
  return { decks, cards };
}
export function useCards(): CardData | null {
  const [data, setData] = useState<CardData | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => void loadCards().then((d) => live && setData(d));
    load();
    const off = db.onChange(load);
    return () => {
      live = false;
      off();
    };
  }, []);
  return data;
}

export async function addDeck(name: string): Promise<string> {
  const d: Deck = { id: uid(), name: name.trim().slice(0, 80) || "Deck", created: Date.now() };
  await db.write(["decks"], (s) => s("decks").put(d));
  return d.id;
}
export async function saveDeck(d: Deck) {
  const c = cleanDeck(d);
  if (c) await db.write(["decks"], (s) => s("decks").put(c));
}
export async function deleteDeck(id: string, cards: Card[]) {
  await db.write(["decks", "cards"], (s) => {
    s("decks").delete(id);
    for (const c of cards) if (c.deck === id) s("cards").delete(c.id);
  });
}
export const newCard = (deck: string, front: string, back: string, i = 0): Card => ({ id: uid() + i.toString(36), deck, front: front.slice(0, MAX_TEXT), back: back.slice(0, MAX_TEXT), created: Date.now() + i, due: 0, interval: 0, ease: 2.5, reps: 0, lapses: 0 });
export async function putCards(cards: Card[]) {
  if (!cards.length) return;
  await db.write(["cards"], (s) => cards.forEach((c) => s("cards").put(c)));
}
export async function deleteCards(ids: string[]) {
  await db.write(["cards"], (s) => ids.forEach((id) => s("cards").delete(id)));
}

/* ---------- SM-2 ---------- */

/**
 * SM-2 with four buttons. Again: relearn (due in 1 minute, interval reset, ease -0.2).
 * Hard / Good / Easy map to quality 3 / 4 / 5; intervals 1, 6, then interval x ease (Hard x1.2, Easy x1.3 bonus).
 */
export function schedule(card: Card, g: Grade, now = Date.now()): Card {
  const c = { ...card, seen: card.seen ?? now };
  if (g === 1) return { ...c, reps: 0, interval: 0, lapses: c.lapses + (c.reps > 0 ? 1 : 0), ease: Math.max(1.3, c.ease - 0.2), due: now + 60000, last: now };
  const q = g + 1; // 3, 4, 5
  const ease = Math.max(1.3, c.ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
  const reps = c.reps + 1;
  let interval: number;
  if (reps === 1) interval = g === 4 ? 4 : 1;
  else if (reps === 2) interval = g === 2 ? 3 : g === 4 ? 8 : 6;
  else interval = Math.round(c.interval * (g === 2 ? 1.2 : g === 4 ? ease * 1.3 : ease));
  interval = Math.max(c.interval + (g === 2 ? 0 : 1), interval, 1);
  interval = Math.min(36500, interval);
  return { ...c, reps, ease, interval, due: startOfDay(now) + interval * DAY, last: now };
}
/** Short label for the interval a grade would give ("1m", "3d", "2mo"). */
export function previewLabel(c: Card, g: Grade, now = Date.now()) {
  const n = schedule(c, g, now);
  if (g === 1) return "1m";
  const d = n.interval;
  if (d < 30) return `${d}d`;
  if (d < 365) return `${Math.round(d / 30)}mo`;
  return `${(d / 365).toFixed(d < 3650 ? 1 : 0)}y`;
}

/** Cards to study now: due reviews (oldest first) then up to the deck's new-card allowance for today. */
export function studyQueue(data: CardData, deck: string | null, now = Date.now()): Card[] {
  const today = startOfDay(now);
  const out: Card[] = [];
  for (const d of data.decks) {
    if (deck && d.id !== deck) continue;
    const mine = data.cards.filter((c) => c.deck === d.id);
    const reviews = mine.filter((c) => !isNew(c) && isDue(c, now)).sort((a, b) => a.due - b.due);
    const introduced = mine.filter((c) => c.seen != null && c.seen >= today).length;
    const allowance = Math.max(0, (d.newPerDay ?? DEFAULT_NEW_PER_DAY) - introduced);
    const fresh = mine.filter(isNew).slice(0, allowance);
    out.push(...reviews, ...fresh);
  }
  return out;
}
export function deckCounts(data: CardData, deck: string, now = Date.now()) {
  const mine = data.cards.filter((c) => c.deck === deck);
  const q = studyQueue(data, deck, now);
  return { total: mine.length, due: q.filter((c) => !isNew(c)).length, fresh: q.filter(isNew).length, unseen: mine.filter(isNew).length };
}

/* ---------- Import / export ---------- */

/** Split delimited text into rows, honouring "quoted, fields" with "" escapes and newlines inside quotes. */
export function parseDelimited(text: string, sep: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') {
        if (text[i + 1] === '"') (cur += '"'), i++;
        else q = false;
      } else cur += ch;
    } else if (ch === '"' && cur === "") q = true;
    else if (ch === sep) row.push(cur), (cur = "");
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cur);
      rows.push(row);
      row = [];
      cur = "";
    } else cur += ch;
  }
  if (cur !== "" || row.length) row.push(cur), rows.push(row);
  return rows;
}

function stripHtml(s: string) {
  if (!/[<&]/.test(s)) return s;
  const withBreaks = s.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(div|p|li)>/gi, "\n");
  const doc = new DOMParser().parseFromString(withBreaks, "text/html");
  return (doc.body.textContent ?? "").replace(/\n{3,}/g, "\n\n").trim();
}

export type ParsedCards = { pairs: [string, string][]; skipped: number; sep: string };

/**
 * CSV, TSV, semicolon lists and Anki "Notes in plain text" exports (tab separated, `#separator:` / `#html:`
 * header lines, HTML fields). The first two columns are front and back; extra columns (tags, deck) are ignored.
 */
export function parseCards(text: string, header = false): ParsedCards {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/);
  let sep = "";
  let html = false;
  const meta = lines.filter((l) => l.startsWith("#") && /^#[a-z ]+:/i.test(l));
  for (const l of meta) {
    const [k, v] = l.slice(1).split(":");
    const key = k.trim().toLowerCase();
    const val = (v ?? "").trim().toLowerCase();
    if (key === "separator") sep = { tab: "\t", comma: ",", semicolon: ";", pipe: "|", space: " " }[val] ?? val.slice(0, 1);
    if (key === "html") html = val === "true";
  }
  const body = lines.filter((l) => !/^#[a-z ]+:/i.test(l)).join("\n");
  if (!sep) {
    const sample = body.split("\n").slice(0, 50).join("\n");
    const count = (c: string) => sample.split(c).length - 1;
    sep = count("\t") ? "\t" : count(";") > count(",") ? ";" : ",";
  }
  const rows = parseDelimited(body, sep);
  const pairs: [string, string][] = [];
  let skipped = 0;
  rows.forEach((r, i) => {
    if (header && i === 0) return;
    if (r.length === 1 && !r[0].trim()) return;
    let [front = "", back = ""] = r;
    if (html || /<(br|div|b|i|span|p)\b/i.test(front + back)) (front = stripHtml(front)), (back = stripHtml(back));
    front = front.trim();
    back = back.trim();
    if (!front || !back) return void skipped++;
    pairs.push([front, back]);
  });
  return { pairs, skipped, sep };
}

const csvCell = (s: string, sep: string) => (/["\n\r]/.test(s) || s.includes(sep) ? `"${s.replace(/"/g, '""')}"` : s);
export function cardsToDelimited(cards: Card[], sep: "," | "\t") {
  return cards.map((c) => `${csvCell(c.front, sep)}${sep}${csvCell(c.back, sep)}`).join("\n") + "\n";
}

export function exportBackup(data: CardData, deck?: string) {
  const decks = deck ? data.decks.filter((d) => d.id === deck) : data.decks;
  const ids = new Set(decks.map((d) => d.id));
  return JSON.stringify({ app: "nifkit", kind: "flashcards", v: 1, exported: new Date().toISOString(), decks, cards: data.cards.filter((c) => ids.has(c.deck)) }, null, 2);
}
/** Merge a backup (same ids are replaced, scheduling kept). Returns cards read, or -1 if not a backup. */
export async function importBackup(text: string): Promise<number> {
  let data: { kind?: string; decks?: unknown; cards?: unknown };
  try {
    data = JSON.parse(text);
  } catch {
    return -1;
  }
  if (data?.kind !== "flashcards" || !Array.isArray(data.decks)) return -1;
  const decks = (data.decks as Partial<Deck>[]).map(cleanDeck).filter((d): d is Deck => !!d).slice(0, 500);
  const ids = new Set(decks.map((d) => d.id));
  const cards = (Array.isArray(data.cards) ? (data.cards as Partial<Card>[]) : []).map(cleanCard).filter((c): c is Card => !!c && ids.has(c.deck)).slice(0, 100000);
  await db.write(["decks", "cards"], (s) => {
    decks.forEach((d) => s("decks").put(d));
    cards.forEach((c) => s("cards").put(c));
  });
  return cards.length;
}

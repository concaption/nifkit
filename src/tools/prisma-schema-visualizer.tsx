"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ErrorText, FileDrop, PaneHeader, Stat, Stats, type ToolProps } from "./kit";
import { DiagramView, type DEdge, type DEntity } from "./_database/diagram";

const SAMPLE = `datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

model User {
  id        Int      @id @default(autoincrement())
  email     String   @unique
  name      String?
  role      Role     @default(USER)
  posts     Post[]
  profile   Profile?
  createdAt DateTime @default(now())
}

model Profile {
  id     Int    @id @default(autoincrement())
  bio    String
  user   User   @relation(fields: [userId], references: [id])
  userId Int    @unique
}

model Post {
  id         Int        @id @default(autoincrement())
  title      String
  published  Boolean    @default(false)
  author     User       @relation(fields: [authorId], references: [id])
  authorId   Int
  categories Category[]
}

model Category {
  id    Int    @id @default(autoincrement())
  name  String @unique
  posts Post[]
}

enum Role {
  USER
  ADMIN
}`;

type PField = { name: string; type: string; list: boolean; optional: boolean; attrs: string };
type Block = { kind: "model" | "enum" | "view" | "type"; name: string; fields: PField[]; values: string[]; blockAttrs: string[] };

function parsePrisma(src: string): Block[] {
  const blocks: Block[] = [];
  const re = /^\s*(model|enum|view|type)\s+(\w+)\s*\{([\s\S]*?)^\s*\}/gm;
  for (const m of src.matchAll(re)) {
    const b: Block = { kind: m[1] as Block["kind"], name: m[2], fields: [], values: [], blockAttrs: [] };
    for (let line of m[3].split("\n")) {
      line = line.replace(/\/\/.*$/, "").trim();
      if (!line) continue;
      if (line.startsWith("@@")) {
        b.blockAttrs.push(line);
        continue;
      }
      if (b.kind === "enum") {
        const v = line.split(/\s+/)[0];
        if (v) b.values.push(v);
        continue;
      }
      const fm = /^(\w+)\s+([\w.]+(?:\([^)]*\))?)(\[\])?(\?)?\s*(.*)$/.exec(line);
      if (fm) b.fields.push({ name: fm[1], type: fm[2], list: !!fm[3], optional: !!fm[4], attrs: fm[5] });
    }
    blocks.push(b);
  }
  return blocks;
}

function listArg(attrs: string, key: string) {
  const m = new RegExp(`${key}\\s*:\\s*\\[([^\\]]*)\\]`).exec(attrs);
  return m ? m[1].split(",").map((s) => s.trim()).filter(Boolean) : [];
}
function relName(attrs: string) {
  const m = /@relation\(\s*(?:name\s*:\s*)?"([^"]+)"/.exec(attrs);
  return m ? m[1] : "";
}

function prismaToDiagram(blocks: Block[]) {
  const models = new Map(blocks.filter((b) => b.kind !== "enum").map((b) => [b.name, b]));
  const entities: DEntity[] = [];
  const edges: DEdge[] = [];
  const seenImplicit = new Set<string>();
  for (const b of blocks) {
    if (b.kind === "enum") {
      entities.push({ id: b.name, title: b.name, kind: "enum", fields: b.values.map((v) => ({ name: v, type: "" })) });
      continue;
    }
    const compositeId = b.blockAttrs.find((a) => a.startsWith("@@id"));
    const idCols = compositeId ? (/\[([^\]]*)\]/.exec(compositeId)?.[1] ?? "").split(",").map((s) => s.trim()) : [];
    const fkCols = new Set(b.fields.flatMap((f) => listArg(f.attrs, "fields")));
    entities.push({
      id: b.name,
      title: b.name,
      kind: b.kind === "model" ? undefined : b.kind,
      fields: b.fields.map((f) => ({
        name: f.name,
        type: f.type + (f.list ? "[]" : "") + (f.optional ? "?" : ""),
        pk: /@id\b/.test(f.attrs) || idCols.includes(f.name),
        fk: fkCols.has(f.name),
        unique: /@unique\b/.test(f.attrs),
        nullable: f.optional,
      })),
    });
    for (const f of b.fields) {
      const target = models.get(f.type);
      if (!target) continue;
      const fields = listArg(f.attrs, "fields");
      const refs = listArg(f.attrs, "references");
      const name = relName(f.attrs);
      const back = target.fields.find((x) => x.type === b.name && relName(x.attrs) === name && (target !== b || x !== f));
      if (fields.length) {
        const unique = fields.length === 1 ? b.fields.find((x) => x.name === fields[0])?.attrs.includes("@unique") : false;
        edges.push({ from: b.name, fromField: fields[0], to: target.name, toField: refs[0], oneToOne: !!unique || (back ? !back.list : false), optional: f.optional, label: name || undefined });
      } else if (f.list && back?.list && !listArg(back.attrs, "fields").length) {
        const k = [b.name, target.name].sort().join("|") + name;
        if (seenImplicit.has(k)) continue;
        seenImplicit.add(k);
        edges.push({ from: b.name, fromField: f.name, to: target.name, toField: back.name, manyToMany: true, label: name || undefined });
      }
    }
  }
  return { entities, edges };
}

export default function PrismaSchemaVisualizer({ t, c }: ToolProps) {
  const [src, setSrc] = useState(SAMPLE);
  const blocks = useMemo(() => parsePrisma(src), [src]);
  const { entities, edges } = useMemo(() => prismaToDiagram(blocks), [blocks]);
  const models = blocks.filter((b) => b.kind !== "enum").length;
  const enums = blocks.length - models;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0">
          <PaneHeader label={t.input} htmlFor="prisma-src">
            <Button size="sm" variant="ghost" onClick={() => setSrc(SAMPLE)}>
              {t.sample}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSrc("")} disabled={!src}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="prisma-src" className="code-field" rows={12} value={src} onChange={(e) => setSrc(e.target.value)} spellCheck={false} dir="ltr" placeholder="model User { id Int @id }" />
        </div>
        <div className="space-y-3">
          <FileDrop compact accept=".prisma,.txt" onFiles={async (f) => f[0] && setSrc(await f[0].text())} c={c} hint={t.dropHint} />
          <Stats className="grid-cols-3 sm:grid-cols-3 lg:grid-cols-3">
            <Stat label={t.models} value={models} />
            <Stat label={t.enums} value={enums} />
            <Stat label={t.relations} value={edges.length} />
          </Stats>
        </div>
      </div>
      {src.trim() && !blocks.length && <ErrorText msg={t.noModels} />}
      {blocks.length > 0 && <DiagramView entities={entities} edges={edges} t={t} c={c} filename="prisma-schema" />}
    </div>
  );
}

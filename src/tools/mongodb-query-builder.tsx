"use client";
import { useMemo, useState } from "react";
import { Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { ErrorText, Segmented, type ToolProps } from "./kit";
import { Outputs } from "./_database/conn";
import { kindOf, parseRelaxed, print, scalar, scalarText, type Flavor, type Kind, type MV } from "./_database/mongo";

type Op = "eq" | "ne" | "gt" | "gte" | "lt" | "lte" | "in" | "nin" | "all" | "exists" | "notExists" | "contains" | "startsWith" | "regex" | "size";
type Cond = { id: number; field: string; op: Op; value: string; kind: Kind };
type SortRow = { id: number; field: string; dir: "1" | "-1" };

const OPS: Op[] = ["eq", "ne", "gt", "gte", "lt", "lte", "in", "nin", "all", "exists", "notExists", "contains", "startsWith", "regex", "size"];
const KINDS: Kind[] = ["auto", "string", "number", "boolean", "date", "objectId", "null"];
const NO_VALUE: Op[] = ["exists", "notExists"];
const LIST: Op[] = ["in", "nin", "all"];
const TEXTY: Op[] = ["contains", "startsWith", "regex"];

const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const listOf = (s: string, kind: Kind): MV => ({ k: "arr", items: s.split(",").map((x) => x.trim()).filter(Boolean).map((x) => scalar(x, kind)) });

function condValue(c: Cond): MV {
  switch (c.op) {
    case "eq":
      return scalar(c.value, c.kind);
    case "exists":
      return { k: "obj", entries: [["$exists", { k: "bool", v: true }]] };
    case "notExists":
      return { k: "obj", entries: [["$exists", { k: "bool", v: false }]] };
    case "contains":
      return { k: "regex", v: escRe(c.value), flags: "i" };
    case "startsWith":
      return { k: "regex", v: "^" + escRe(c.value), flags: "" };
    case "regex": {
      const m = /^\/(.*)\/([imsx]*)$/.exec(c.value);
      return m ? { k: "regex", v: m[1], flags: m[2] } : { k: "regex", v: c.value, flags: "" };
    }
    case "size":
      return { k: "obj", entries: [["$size", { k: "num", v: Number(c.value) || 0 }]] };
    default:
      return { k: "obj", entries: [["$" + c.op, LIST.includes(c.op) ? listOf(c.value, c.kind) : scalar(c.value, c.kind)]] };
  }
}

function buildFilter(conds: Cond[], mode: "and" | "or"): MV {
  const used = conds.filter((c) => c.field.trim());
  const pairs: [string, MV][] = used.map((c) => [c.field.trim(), condValue(c)]);
  if (mode === "or" && pairs.length > 1) return { k: "obj", entries: [["$or", { k: "arr", items: pairs.map((p) => ({ k: "obj", entries: [p] })) }]] };
  // AND: merge operator objects on the same field; fall back to $and when that is impossible.
  const merged = new Map<string, MV>();
  let clash = false;
  for (const [f, v] of pairs) {
    const prev = merged.get(f);
    if (!prev) merged.set(f, v);
    else if (prev.k === "obj" && v.k === "obj" && !v.entries.some(([k]) => prev.entries.some(([pk]) => pk === k))) merged.set(f, { k: "obj", entries: [...prev.entries, ...v.entries] });
    else clash = true;
  }
  if (clash) return { k: "obj", entries: [["$and", { k: "arr", items: pairs.map((p) => ({ k: "obj", entries: [p] })) }]] };
  return { k: "obj", entries: [...merged] };
}

let nextId = 100;

function toConds(filter: MV): { conds: Cond[]; mode: "and" | "or" } {
  if (filter.k !== "obj") throw new Error("A filter must be an object { ... }");
  const out: Cond[] = [];
  let mode: "and" | "or" = "and";
  const add = (field: string, v: MV) => {
    const push = (op: Op, val: MV | null) => out.push({ id: nextId++, field, op, value: val ? scalarText(val) : "", kind: val && val.k !== "arr" ? kindOf(val) : val?.k === "arr" && val.items[0] ? kindOf(val.items[0]) : "auto" });
    if (v.k === "regex") {
      if (v.flags === "i" && !/[\\^$.*+?()[\]{}|]/.test(v.v)) push("contains", { k: "str", v: v.v });
      else if (!v.flags && /^\^/.test(v.v) && !/[\\$.*+?()[\]{}|]/.test(v.v.slice(1))) push("startsWith", { k: "str", v: v.v.slice(1) });
      else out.push({ id: nextId++, field, op: "regex", value: `/${v.v}/${v.flags}`, kind: "auto" });
    } else if (v.k === "obj" && v.entries.length && v.entries.every(([k]) => k.startsWith("$"))) {
      for (const [k, x] of v.entries) {
        const op = k.slice(1);
        if (op === "exists") push(x.k === "bool" && !x.v ? "notExists" : "exists", null);
        else if (op === "regex" && x.k === "str") out.push({ id: nextId++, field, op: "regex", value: x.v, kind: "auto" });
        else if ((OPS as string[]).includes(op)) push(op as Op, x);
        else throw new Error(`Operator ${k} is not supported by the builder`);
      }
    } else push("eq", v);
  };
  for (const [k, v] of filter.entries) {
    if ((k === "$and" || k === "$or") && v.k === "arr") {
      if (k === "$or") mode = "or";
      for (const item of v.items) {
        if (item.k !== "obj") throw new Error(`${k} items must be objects`);
        for (const [f, x] of item.entries) add(f, x);
      }
    } else if (k.startsWith("$")) throw new Error(`Operator ${k} is not supported by the builder`);
    else add(k, v);
  }
  return { conds: out, mode };
}

const INIT: Cond[] = [
  { id: 1, field: "status", op: "eq", value: "active", kind: "auto" },
  { id: 2, field: "age", op: "gte", value: "18", kind: "auto" },
  { id: 3, field: "tags", op: "in", value: "mongodb, nosql", kind: "auto" },
  { id: 4, field: "createdAt", op: "gte", value: "2024-01-01", kind: "date" },
];

export default function MongodbQueryBuilder({ t, c }: ToolProps) {
  const [coll, setColl] = useState("users");
  const [conds, setConds] = useState<Cond[]>(INIT);
  const [mode, setMode] = useState<"and" | "or">("and");
  const [sorts, setSorts] = useState<SortRow[]>([{ id: 1, field: "createdAt", dir: "-1" }]);
  const [include, setInclude] = useState("name, email, createdAt");
  const [exclude, setExclude] = useState("");
  const [limit, setLimit] = useState<number | null>(20);
  const [skip, setSkip] = useState<number | null>(null);
  const [paste, setPaste] = useState("");
  const [pasteErr, setPasteErr] = useState<string | null>(null);

  const upd = (id: number, p: Partial<Cond>) => setConds((cs) => cs.map((x) => (x.id === id ? { ...x, ...p } : x)));

  const out = useMemo(() => {
    const filter = buildFilter(conds, mode);
    const proj: [string, MV][] = [
      ...include.split(",").map((x) => x.trim()).filter(Boolean).map((f) => [f, { k: "num", v: 1 }] as [string, MV]),
      ...exclude.split(",").map((x) => x.trim()).filter(Boolean).map((f) => [f, { k: "num", v: 0 }] as [string, MV]),
    ];
    const projection: MV = { k: "obj", entries: proj };
    const sortRows = sorts.filter((s) => s.field.trim());
    const sort: MV = { k: "obj", entries: sortRows.map((s) => [s.field.trim(), { k: "num", v: Number(s.dir) }]) };
    const P = (v: MV, f: Flavor, i = 0) => print(v, f, i);
    const ident = /^[A-Za-z_]\w*$/.test(coll) ? `db.${coll}` : `db.getCollection(${JSON.stringify(coll)})`;

    const shell = `${ident}.find(${P(filter, "shell")}${proj.length ? `, ${P(projection, "shell")}` : ""})${sortRows.length ? `.sort(${P(sort, "shell")})` : ""}${skip ? `.skip(${skip})` : ""}${limit ? `.limit(${limit})` : ""}`;

    const nodeOpts: [string, MV][] = [];
    if (proj.length) nodeOpts.push(["projection", projection]);
    if (sortRows.length) nodeOpts.push(["sort", sort]);
    if (skip) nodeOpts.push(["skip", { k: "num", v: skip }]);
    if (limit) nodeOpts.push(["limit", { k: "num", v: limit }]);
    const nodeUses = (v: string) => (v.includes("new ObjectId(") ? `import { MongoClient, ObjectId } from "mongodb";\n\n` : `import { MongoClient } from "mongodb";\n\n`);
    const nodeBody = `const docs = await db\n  .collection(${JSON.stringify(coll)})\n  .find(${P(filter, "node", 1)}${nodeOpts.length ? `, ${P({ k: "obj", entries: nodeOpts }, "node", 1)}` : ""})\n  .toArray();`;
    const node = nodeUses(nodeBody) + nodeBody;

    const pyBody = `docs = list(\n    db[${JSON.stringify(coll)}]\n    .find(${P(filter, "python", 1)}${proj.length ? `, ${P(projection, "python", 1)}` : ""})${sortRows.length ? `\n    .sort([${sortRows.map((s) => `(${JSON.stringify(s.field.trim())}, ${s.dir === "1" ? "ASCENDING" : "DESCENDING"})`).join(", ")}])` : ""}${skip ? `\n    .skip(${skip})` : ""}${limit ? `\n    .limit(${limit})` : ""}\n)`;
    const pyImports = [pyBody.includes("ObjectId(") && "from bson import ObjectId", pyBody.includes("datetime.") && "from datetime import datetime", sortRows.length && "from pymongo import ASCENDING, DESCENDING"].filter(Boolean).join("\n");
    const python = (pyImports ? pyImports + "\n\n" : "") + pyBody;

    const stages: MV[] = [];
    if (filter.k === "obj" && filter.entries.length) stages.push({ k: "obj", entries: [["$match", filter]] });
    if (sortRows.length) stages.push({ k: "obj", entries: [["$sort", sort]] });
    if (skip) stages.push({ k: "obj", entries: [["$skip", { k: "num", v: skip }]] });
    if (limit) stages.push({ k: "obj", entries: [["$limit", { k: "num", v: limit }]] });
    if (proj.length) stages.push({ k: "obj", entries: [["$project", projection]] });
    const agg = `${ident}.aggregate(${P({ k: "arr", items: stages }, "shell")})`;

    return { filter: P(filter, "shell"), ejson: P(filter, "json"), shell, node, python, agg };
  }, [conds, mode, sorts, include, exclude, limit, skip, coll]);

  const importFilter = (text: string) => {
    setPaste(text);
    if (!text.trim()) return setPasteErr(null);
    try {
      const src = text.trim().replace(/^db\.[\w.]+\.find\(\s*/, "").replace(/\)\s*;?\s*$/, "");
      const r = toConds(parseRelaxed(src));
      setConds(r.conds);
      setMode(r.mode);
      setPasteErr(null);
    } catch (e) {
      setPasteErr(`${t.parseError} ${(e as Error).message}`);
    }
  };

  return (
    <div className="space-y-4">
      <div className="panel space-y-2">
        <label htmlFor="mq-paste" className="block text-sm font-medium text-text-primary">
          {t.pasteLabel}
        </label>
        <textarea
          id="mq-paste"
          dir="ltr"
          rows={2}
          value={paste}
          onChange={(e) => importFilter(e.target.value)}
          placeholder='{ status: "active", age: { $gte: 18 } }'
          className="w-full resize-y rounded-xl border border-border bg-surface-card px-4 py-3 font-mono text-sm text-text-primary placeholder:text-text-muted hover:border-border-hover focus:border-brand-primary focus:shadow-focus focus:outline-none"
        />
        <ErrorText msg={pasteErr} />
      </div>

      <div className="panel space-y-4">
        <div className="flex flex-wrap items-end gap-4">
          <div className="w-full sm:w-56">
            <Input label={t.collection} value={coll} onChange={(e) => setColl(e.target.value)} dir="ltr" />
          </div>
          <Segmented
            label={t.match}
            showLabel
            value={mode}
            onChange={setMode}
            options={[
              { value: "and", label: t.matchAll },
              { value: "or", label: t.matchAny },
            ]}
          />
        </div>
        <fieldset className="space-y-3">
          <legend className="mb-2 text-sm font-medium text-text-primary">{t.conditions}</legend>
          {conds.map((x, i) => (
            <div key={x.id} className="grid grid-cols-2 gap-2 rounded-xl border border-border p-3 sm:grid-cols-[1fr_10rem_1.4fr_8rem_auto] sm:border-0 sm:p-0">
              <Input aria-label={`${t.field} ${i + 1}`} placeholder={t.field} value={x.field} onChange={(e) => upd(x.id, { field: e.target.value })} dir="ltr" />
              <Select aria-label={`${t.operator} ${i + 1}`} value={x.op} onChange={(v) => upd(x.id, { op: v as Op })} options={OPS.map((o) => ({ value: o, label: t[`op_${o}`] }))} />
              <div className="col-span-2 sm:col-span-1">
                {!NO_VALUE.includes(x.op) && (
                  <Input
                    aria-label={`${t.value} ${i + 1}`}
                    placeholder={LIST.includes(x.op) ? t.listHint : x.op === "regex" ? "/^ada/i" : t.value}
                    value={x.value}
                    onChange={(e) => upd(x.id, { value: e.target.value })}
                    dir="ltr"
                  />
                )}
              </div>
              {!NO_VALUE.includes(x.op) && !TEXTY.includes(x.op) && x.op !== "size" ? (
                <Select aria-label={`${t.type} ${i + 1}`} value={x.kind} onChange={(v) => upd(x.id, { kind: v as Kind })} options={KINDS.map((k) => ({ value: k, label: t[`k_${k}`] }))} />
              ) : (
                <span className="hidden sm:block" />
              )}
              <div className="flex justify-end">
                <IconButton label={`${t.remove} ${i + 1}`} onClick={() => setConds((cs) => cs.filter((y) => y.id !== x.id))}>
                  <Trash2 />
                </IconButton>
              </div>
            </div>
          ))}
          <Button variant="secondary" size="sm" onClick={() => setConds((cs) => [...cs, { id: nextId++, field: "", op: "eq", value: "", kind: "auto" }])}>
            <Plus className="me-1.5 h-4 w-4" />
            {t.addCondition}
          </Button>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="mb-2 text-sm font-medium text-text-primary">{t.sort}</legend>
          {sorts.map((s, i) => (
            <div key={s.id} className="grid grid-cols-[1fr_9rem_auto] gap-2">
              <Input aria-label={`${t.sortField} ${i + 1}`} placeholder={t.field} value={s.field} onChange={(e) => setSorts((ss) => ss.map((y) => (y.id === s.id ? { ...y, field: e.target.value } : y)))} dir="ltr" />
              <Select
                aria-label={`${t.direction} ${i + 1}`}
                value={s.dir}
                onChange={(v) => setSorts((ss) => ss.map((y) => (y.id === s.id ? { ...y, dir: v as "1" | "-1" } : y)))}
                options={[
                  { value: "1", label: t.asc },
                  { value: "-1", label: t.desc },
                ]}
              />
              <IconButton label={`${t.remove} ${i + 1}`} onClick={() => setSorts((ss) => ss.filter((y) => y.id !== s.id))}>
                <Trash2 />
              </IconButton>
            </div>
          ))}
          <Button variant="secondary" size="sm" onClick={() => setSorts((ss) => [...ss, { id: nextId++, field: "", dir: "1" }])}>
            <Plus className="me-1.5 h-4 w-4" />
            {t.addSort}
          </Button>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Input label={t.include} value={include} onChange={(e) => setInclude(e.target.value)} placeholder="name, email" dir="ltr" />
          <Input label={t.exclude} value={exclude} onChange={(e) => setExclude(e.target.value)} placeholder="_id" dir="ltr" />
          <NumberField label={t.limit} value={limit} onChange={setLimit} min={0} allowEmpty />
          <NumberField label={t.skip} value={skip} onChange={setSkip} min={0} allowEmpty />
        </div>
        {include.trim() && exclude.split(",").some((x) => x.trim() && x.trim() !== "_id") && <p className="text-sm text-semantic-warning-muted-foreground">{t.projMix}</p>}
      </div>

      <Outputs
        c={c}
        rows={[
          [t.filter, out.filter],
          ["mongosh", out.shell],
          ["Node.js", out.node],
          ["PyMongo", out.python],
          [t.aggregate, out.agg],
          [t.ejson, out.ejson],
        ]}
      />
    </div>
  );
}

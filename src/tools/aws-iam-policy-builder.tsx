"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Check, ErrorText, Segmented, fmt, type ToolProps } from "./kit";
import { CONDITION_KEYS, OPERATORS, SERVICES, SERVICE_IDS, isRead } from "./_devops/aws-data";
import { Area, Chip, CodeOut, GenLayout, Grid, Pick, Presets, Rows, Section, Txt, lines, list } from "./_devops/ui";

type Cond = { op: string; key: string; values: string };
type St = { sid: string; effect: "Allow" | "Deny"; service: string; actions: string[]; all: boolean; custom: string; resources: string; principal: string; conds: Cond[] };

const st = (p: Partial<St>): St => ({ sid: "", effect: "Allow", service: "s3", actions: [], all: false, custom: "", resources: "", principal: "", conds: [], ...p });

const PRESETS: Record<string, St[]> = {
  s3read: [
    st({ sid: "ListBucket", service: "s3", actions: ["ListBucket", "GetBucketLocation"], resources: "arn:aws:s3:::my-bucket" }),
    st({ sid: "ReadObjects", service: "s3", actions: ["GetObject"], resources: "arn:aws:s3:::my-bucket/*" }),
  ],
  lambdaLogs: [st({ sid: "Logs", service: "logs", actions: ["CreateLogGroup", "CreateLogStream", "PutLogEvents"], resources: "arn:aws:logs:us-east-1:123456789012:log-group:/aws/lambda/my-function:*" })],
  dynamo: [st({ sid: "TableCrud", service: "dynamodb", actions: ["GetItem", "BatchGetItem", "Query", "PutItem", "UpdateItem", "DeleteItem", "BatchWriteItem", "ConditionCheckItem"], resources: "arn:aws:dynamodb:us-east-1:123456789012:table/my-table\narn:aws:dynamodb:us-east-1:123456789012:table/my-table/index/*" })],
  ecrPush: [
    st({ sid: "Login", service: "ecr", actions: ["GetAuthorizationToken"], resources: "*" }),
    st({ sid: "Push", service: "ecr", actions: ["BatchCheckLayerAvailability", "InitiateLayerUpload", "UploadLayerPart", "CompleteLayerUpload", "PutImage", "BatchGetImage"], resources: "arn:aws:ecr:us-east-1:123456789012:repository/my-app" }),
  ],
  mfa: [st({ sid: "DenyWithoutMFA", effect: "Deny", service: "iam", all: true, resources: "*", conds: [{ op: "BoolIfExists", key: "aws:MultiFactorAuthPresent", values: "false" }] })],
};

function toPolicy(sts: St[]) {
  const warn: string[] = [];
  const Statement = sts.map((s, i) => {
    const acts = [...(s.all ? [`${s.service}:*`] : s.actions.map((a) => `${s.service}:${a}`)), ...list(s.custom)];
    if (!acts.length) warn.push(`noActions${i + 1}`);
    const res = lines(s.resources);
    const principal = s.principal.trim();
    const o: Record<string, unknown> = {};
    if (s.sid.trim()) {
      o.Sid = s.sid.trim();
      if (!/^[A-Za-z0-9]+$/.test(s.sid.trim())) warn.push("sid");
    }
    o.Effect = s.effect;
    if (principal) o.Principal = principal === "*" ? "*" : principal.startsWith("{") ? safeJson(principal) : /^\d{12}$/.test(principal) ? { AWS: `arn:aws:iam::${principal}:root` } : principal.endsWith(".amazonaws.com") ? { Service: principal } : { AWS: principal };
    o.Action = acts.length === 1 ? acts[0] : acts;
    if (res.length) o.Resource = res.length === 1 ? res[0] : res;
    else warn.push("noResource");
    const conds = s.conds.filter((c) => c.key.trim() && c.op.trim());
    if (conds.length) {
      const C: Record<string, Record<string, string | string[]>> = {};
      for (const c of conds) {
        const vals = list(c.values);
        (C[c.op] ??= {})[c.key.trim()] = vals.length === 1 ? vals[0] : vals;
      }
      o.Condition = C;
    }
    if (s.effect === "Allow" && acts.some((a) => a === "*" || a.endsWith(":*")) && res.includes("*")) warn.push("wild");
    if (s.effect === "Allow" && acts.includes("iam:PassRole") && res.includes("*")) warn.push("passRole");
    if (s.effect === "Allow" && principal === "*" && !conds.length) warn.push("public");
    if (s.service === "s3" && s.actions.includes("ListBucket") && res.some((r) => r.endsWith("/*")) && !res.some((r) => /^arn:aws:s3:::[^/]+$/.test(r))) warn.push("s3list");
    return o;
  });
  const doc = { Version: "2012-10-17", Statement };
  const json = JSON.stringify(doc, null, 2);
  const compact = JSON.stringify(doc).length;
  if (compact > 6144) warn.push("size");
  return { json, warn: [...new Set(warn)], compact };
}

function safeJson(s: string) {
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
}

function fromPolicy(text: string): St[] {
  const doc = JSON.parse(text);
  const raw = Array.isArray(doc.Statement) ? doc.Statement : doc.Statement ? [doc.Statement] : [];
  return raw.map((r: Record<string, unknown>) => {
    const acts: string[] = ([] as string[]).concat((r.Action as string | string[]) ?? []);
    const prefix = acts[0]?.includes(":") ? acts[0].split(":")[0] : "s3";
    const svc = SERVICES.find((s) => s.id === prefix);
    const mine = acts.filter((a) => a.startsWith(prefix + ":")).map((a) => a.slice(prefix.length + 1));
    const all = mine.includes("*");
    const known = svc ? mine.filter((a) => svc.actions.includes(a)) : [];
    const custom = acts.filter((a) => !(a.startsWith(prefix + ":") && (known.includes(a.slice(prefix.length + 1)) || (all && a === `${prefix}:*`))));
    const conds: Cond[] = [];
    for (const [op, kv] of Object.entries((r.Condition as Record<string, Record<string, string | string[]>>) ?? {})) for (const [k, v] of Object.entries(kv)) conds.push({ op, key: k, values: ([] as string[]).concat(v).join(", ") });
    const p = r.Principal as unknown;
    return st({
      sid: (r.Sid as string) ?? "",
      effect: r.Effect === "Deny" ? "Deny" : "Allow",
      service: SERVICE_IDS.has(prefix) ? prefix : "s3",
      actions: SERVICE_IDS.has(prefix) ? known : [],
      all: SERVICE_IDS.has(prefix) && all,
      custom: (SERVICE_IDS.has(prefix) ? custom : acts).join(", "),
      resources: ([] as string[]).concat((r.Resource as string | string[]) ?? []).join("\n"),
      principal: p === undefined ? "" : typeof p === "string" ? p : JSON.stringify(p),
      conds,
    });
  });
}

function StatementForm({ s, u, t }: { s: St; u: (p: Partial<St>) => void; t: Record<string, string> }) {
  const svc = SERVICES.find((x) => x.id === s.service)!;
  const [q, setQ] = useState("");
  const shown = svc.actions.filter((a) => !q || a.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="space-y-3">
      <Grid cols={3}>
        <Txt label={t.sid} value={s.sid} set={(sid) => u({ sid })} placeholder="ReadObjects" />
        <div>
          <span className="label">{t.effect}</span>
          <Segmented label={t.effect} value={s.effect} onChange={(effect) => u({ effect })} options={[{ value: "Allow", label: "Allow" }, { value: "Deny", label: "Deny" }]} />
        </div>
        <Pick label={t.service} value={s.service} set={(service) => u({ service, actions: [], all: false })} options={SERVICES.map((x) => ({ value: x.id, label: `${x.name} (${x.id})` }))} searchable />
      </Grid>
      <div>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className="label mb-0">{t.actions}</span>
          <Check label={fmt(t.allActions, { svc: `${s.service}:*` })} v={s.all} set={(all) => u({ all })} />
          {!s.all && (
            <>
              <Button type="button" size="sm" variant="ghost" onClick={() => u({ actions: svc.actions.filter(isRead) })}>
                {t.readOnly}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => u({ actions: [] })}>
                {t.none}
              </Button>
            </>
          )}
        </div>
        {!s.all && (
          <>
            {svc.actions.length > 10 && <input aria-label={t.filter} className="field mb-2 h-8 text-sm" placeholder={t.filter} value={q} onChange={(e) => setQ(e.target.value)} />}
            <div className="flex flex-wrap gap-1.5 font-mono" dir="ltr">
              {shown.map((a) => (
                <Chip key={a} on={s.actions.includes(a)} onClick={() => u({ actions: s.actions.includes(a) ? s.actions.filter((x) => x !== a) : [...s.actions, a] })}>
                  {a}
                </Chip>
              ))}
            </div>
          </>
        )}
        <Txt label={t.custom} value={s.custom} set={(custom) => u({ custom })} placeholder="s3:GetObjectAttributes, sqs:*" className="mt-3" hint={t.customHint} />
      </div>
      <Area label={t.resources} value={s.resources} set={(resources) => u({ resources })} rows={2} placeholder={svc.arn} hint={fmt(t.resourcesHint, { arn: svc.arn })} />
      <Txt label={t.principal} value={s.principal} set={(principal) => u({ principal })} placeholder="123456789012, arn:aws:iam::...:role/x, lambda.amazonaws.com or *" hint={t.principalHint} />
      <div>
        <span className="label">{t.conditions}</span>
        <Rows
          items={s.conds}
          set={(conds) => u({ conds })}
          make={() => ({ op: "StringEquals", key: "aws:RequestedRegion", values: "" })}
          addLabel={t.addCond}
          c={{ remove: t.remove, moveUp: "", moveDown: "" }}
          render={(c, cu) => (
            <Grid cols={3}>
              <Pick label={t.operator} value={c.op} set={(op) => cu({ op })} options={[...new Set([...OPERATORS, c.op])].map((o) => ({ value: o, label: o }))} searchable />
              <Pick label={t.condKey} value={c.key} set={(key) => cu({ key })} options={[...new Set([c.key, ...CONDITION_KEYS])].filter(Boolean).map((k) => ({ value: k, label: k }))} searchable />
              <Txt label={t.values} value={c.values} set={(values) => cu({ values })} placeholder="us-east-1, eu-west-1" />
            </Grid>
          )}
        />
      </div>
    </div>
  );
}

export default function AwsIamPolicyBuilder({ t, c }: ToolProps) {
  const [sts, setSts] = useState<St[]>(PRESETS.s3read);
  const [importText, setImportText] = useState("");
  const [err, setErr] = useState("");
  const out = useMemo(() => toPolicy(sts), [sts]);
  const warnText = out.warn.map((w) => (w.startsWith("noActions") ? fmt(t.w_noActions, { n: w.replace(/\D/g, "") }) : t[`w_${w}`]));
  return (
    <GenLayout
      form={
        <>
          <Presets label={t.presets} items={[{ id: "s3read", label: t.p_s3read }, { id: "lambdaLogs", label: t.p_lambda }, { id: "dynamo", label: t.p_dynamo }, { id: "ecrPush", label: t.p_ecr }, { id: "mfa", label: t.p_mfa }]} onPick={(id) => setSts(PRESETS[id].map((x) => ({ ...x })))} />
          <Section title={t.statements}>
            <Rows items={sts} set={setSts} make={() => st({})} addLabel={t.addStatement} c={c} reorder min={1} render={(s, u) => <StatementForm s={s} u={u} t={{ ...t, remove: c.remove }} />} />
          </Section>
          <Section title={t.import}>
            <Area label={t.importLabel} value={importText} set={setImportText} rows={4} placeholder='{"Version": "2012-10-17", "Statement": [...]}' />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={!importText.trim()}
              onClick={() => {
                try {
                  const r = fromPolicy(importText);
                  if (!r.length) throw new Error();
                  setSts(r);
                  setErr("");
                } catch {
                  setErr(t.importErr);
                }
              }}
            >
              {t.load}
            </Button>
            <ErrorText msg={err} />
          </Section>
        </>
      }
      code={<CodeOut value={out.json} c={c} label="policy.json" filename="policy.json" rows={26} warnings={warnText} note={fmt(t.size, { n: out.compact })} />}
    />
  );
}

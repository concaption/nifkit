"use client";
import { useMemo, useState } from "react";
import { Check, type ToolProps } from "./kit";
import { CodeOut, GenLayout, Grid, Section, Txt, list } from "./_devops/ui";

const RULES = ["tls", "publicRead", "cloudfront", "crossRead", "crossWrite", "kms", "ip", "vpce", "org", "noDelete", "albLogs", "cloudtrail"] as const;
type Rule = (typeof RULES)[number];

type P = {
  bucket: string;
  account: string;
  region: string;
  prefix: string;
  distribution: string;
  accounts: string;
  kmsKey: string;
  cidrs: string;
  vpce: string;
  orgId: string;
  admin: string;
  trail: string;
};

const START: P = { bucket: "my-bucket", account: "123456789012", region: "us-east-1", prefix: "", distribution: "E2EXAMPLE123", accounts: "210987654321", kmsKey: "", cidrs: "203.0.113.0/24", vpce: "vpce-0abc123def4567890", orgId: "o-exampleorgid", admin: "arn:aws:iam::123456789012:role/Admin", trail: "management-events" };

function build(on: Rule[], p: P) {
  const warn: string[] = [];
  const b = p.bucket.trim() || "my-bucket";
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(b) || b.includes("..")) warn.push("bucket");
  const acct = p.account.trim() || "123456789012";
  if (!/^\d{12}$/.test(acct)) warn.push("account");
  const pre = p.prefix.trim().replace(/^\/+/, "").replace(/\/?$/, p.prefix.trim() ? "/" : "");
  const bucketArn = `arn:aws:s3:::${b}`;
  const objects = `${bucketArn}/${pre}*`;
  const allObjects = `${bucketArn}/*`;
  const S: Record<string, unknown>[] = [];
  const others = list(p.accounts).map((a) => (/^\d{12}$/.test(a) ? `arn:aws:iam::${a}:root` : a));
  const one = <T,>(a: T[]) => (a.length === 1 ? a[0] : a);

  if (on.includes("tls")) S.push({ Sid: "DenyInsecureTransport", Effect: "Deny", Principal: "*", Action: "s3:*", Resource: [bucketArn, allObjects], Condition: { Bool: { "aws:SecureTransport": "false" } } });
  if (on.includes("publicRead")) {
    S.push({ Sid: "PublicReadGetObject", Effect: "Allow", Principal: "*", Action: "s3:GetObject", Resource: objects });
    warn.push("public");
  }
  if (on.includes("cloudfront")) {
    const dist = p.distribution.trim().startsWith("arn:") ? p.distribution.trim() : `arn:aws:cloudfront::${acct}:distribution/${p.distribution.trim() || "EDFDVBD6EXAMPLE"}`;
    S.push({ Sid: "AllowCloudFrontServicePrincipalReadOnly", Effect: "Allow", Principal: { Service: "cloudfront.amazonaws.com" }, Action: "s3:GetObject", Resource: objects, Condition: { StringEquals: { "AWS:SourceArn": dist } } });
  }
  if (on.includes("crossRead") || on.includes("crossWrite")) {
    if (!others.length) warn.push("noAccounts");
    else {
      S.push({ Sid: "CrossAccountList", Effect: "Allow", Principal: { AWS: one(others) }, Action: "s3:ListBucket", Resource: bucketArn, ...(pre ? { Condition: { StringLike: { "s3:prefix": [`${pre}*`] } } } : {}) });
      const acts = on.includes("crossWrite") ? ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"] : ["s3:GetObject"];
      S.push({ Sid: on.includes("crossWrite") ? "CrossAccountReadWrite" : "CrossAccountRead", Effect: "Allow", Principal: { AWS: one(others) }, Action: one(acts), Resource: objects });
      warn.push("crossIam");
    }
  }
  if (on.includes("kms")) {
    S.push({ Sid: "DenyNonKmsUploads", Effect: "Deny", Principal: "*", Action: "s3:PutObject", Resource: allObjects, Condition: { StringNotEquals: { "s3:x-amz-server-side-encryption": "aws:kms" } } });
    if (p.kmsKey.trim()) S.push({ Sid: "DenyWrongKmsKey", Effect: "Deny", Principal: "*", Action: "s3:PutObject", Resource: allObjects, Condition: { StringNotEqualsIfExists: { "s3:x-amz-server-side-encryption-aws-kms-key-id": p.kmsKey.trim() } } });
    warn.push("kmsDefault");
  }
  if (on.includes("ip")) {
    const c = list(p.cidrs);
    if (!c.length) warn.push("noCidr");
    S.push({ Sid: "DenyOutsideAllowedIps", Effect: "Deny", Principal: "*", Action: "s3:*", Resource: [bucketArn, allObjects], Condition: { NotIpAddress: { "aws:SourceIp": one(c.length ? c : ["203.0.113.0/24"]) } } });
    warn.push("lockout");
  }
  if (on.includes("vpce")) {
    S.push({ Sid: "DenyOutsideVpcEndpoint", Effect: "Deny", Principal: "*", Action: "s3:*", Resource: [bucketArn, allObjects], Condition: { StringNotEquals: { "aws:SourceVpce": one(list(p.vpce)) } } });
    warn.push("lockout");
  }
  if (on.includes("org")) S.push({ Sid: "DenyOutsideOrganization", Effect: "Deny", Principal: "*", Action: "s3:*", Resource: [bucketArn, allObjects], Condition: { StringNotEquals: { "aws:PrincipalOrgID": p.orgId.trim() || "o-exampleorgid" }, Bool: { "aws:PrincipalIsAWSService": "false" } } });
  if (on.includes("noDelete")) {
    const ex = list(p.admin);
    S.push({ Sid: "DenyObjectDeletion", Effect: "Deny", Principal: "*", Action: ["s3:DeleteObject", "s3:DeleteObjectVersion", "s3:PutLifecycleConfiguration"], Resource: [bucketArn, allObjects], ...(ex.length ? { Condition: { ArnNotLike: { "aws:PrincipalArn": one(ex) } } } : {}) });
  }
  if (on.includes("albLogs")) {
    S.push({ Sid: "AllowElbAccessLogs", Effect: "Allow", Principal: { Service: "logdelivery.elasticloadbalancing.amazonaws.com" }, Action: "s3:PutObject", Resource: `${bucketArn}/${pre}AWSLogs/${acct}/*` });
    warn.push("alb");
  }
  if (on.includes("cloudtrail")) {
    const trailArn = `arn:aws:cloudtrail:${p.region.trim() || "us-east-1"}:${acct}:trail/${p.trail.trim() || "management-events"}`;
    S.push({ Sid: "CloudTrailAclCheck", Effect: "Allow", Principal: { Service: "cloudtrail.amazonaws.com" }, Action: "s3:GetBucketAcl", Resource: bucketArn, Condition: { StringEquals: { "aws:SourceArn": trailArn } } });
    S.push({ Sid: "CloudTrailWrite", Effect: "Allow", Principal: { Service: "cloudtrail.amazonaws.com" }, Action: "s3:PutObject", Resource: `${bucketArn}/${pre}AWSLogs/${acct}/*`, Condition: { StringEquals: { "s3:x-amz-acl": "bucket-owner-full-control", "aws:SourceArn": trailArn } } });
  }
  if (!S.length) warn.push("empty");
  const json = JSON.stringify({ Version: "2012-10-17", Statement: S }, null, 2);
  if (JSON.stringify({ Version: "2012-10-17", Statement: S }).length > 20480) warn.push("size");
  const cli = `aws s3api put-bucket-policy --bucket ${b} --policy file://bucket-policy.json`;
  return { json, warn: [...new Set(warn)], cli };
}

export default function S3BucketPolicyGenerator({ t, c }: ToolProps) {
  const [on, setOn] = useState<Rule[]>(["tls", "cloudfront"]);
  const [p, setP] = useState<P>(START);
  const up = (x: Partial<P>) => setP((y) => ({ ...y, ...x }));
  const out = useMemo(() => build(on, p), [on, p]);
  const has = (r: Rule) => on.includes(r);
  const toggle = (r: Rule, v: boolean) => setOn((x) => (v ? [...x, r] : x.filter((y) => y !== r)));
  return (
    <GenLayout
      form={
        <>
          <Section title={t.bucket}>
            <Grid>
              <Txt label={t.bucketName} value={p.bucket} set={(bucket) => up({ bucket })} />
              <Txt label={t.account} value={p.account} set={(account) => up({ account })} />
              <Txt label={t.prefix} value={p.prefix} set={(prefix) => up({ prefix })} placeholder="public/" hint={t.prefixHint} />
            </Grid>
          </Section>
          <Section title={t.rules}>
            <div className="space-y-3">
              {RULES.map((r) => (
                <div key={r} className="rounded-xl border border-border bg-surface-section p-3">
                  <Check label={t[`r_${r}`]} v={has(r)} set={(v) => toggle(r, v)} />
                  <p className="ms-7 text-xs text-text-tertiary">{t[`h_${r}`]}</p>
                  {has(r) && (
                    <div className="ms-7 mt-3">
                      {r === "cloudfront" && <Txt label={t.distribution} value={p.distribution} set={(distribution) => up({ distribution })} hint={t.distributionHint} />}
                      {(r === "crossRead" || r === "crossWrite") && <Txt label={t.accounts} value={p.accounts} set={(accounts) => up({ accounts })} hint={t.accountsHint} />}
                      {r === "kms" && <Txt label={t.kmsKey} value={p.kmsKey} set={(kmsKey) => up({ kmsKey })} placeholder="arn:aws:kms:us-east-1:123456789012:key/..." />}
                      {r === "ip" && <Txt label={t.cidrs} value={p.cidrs} set={(cidrs) => up({ cidrs })} />}
                      {r === "vpce" && <Txt label={t.vpce} value={p.vpce} set={(vpce) => up({ vpce })} />}
                      {r === "org" && <Txt label={t.orgId} value={p.orgId} set={(orgId) => up({ orgId })} />}
                      {r === "noDelete" && <Txt label={t.admin} value={p.admin} set={(admin) => up({ admin })} hint={t.adminHint} />}
                      {r === "cloudtrail" && (
                        <Grid>
                          <Txt label={t.trail} value={p.trail} set={(trail) => up({ trail })} />
                          <Txt label={t.region} value={p.region} set={(region) => up({ region })} />
                        </Grid>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </Section>
        </>
      }
      code={
        <>
          <CodeOut value={out.json} c={c} label="bucket-policy.json" filename="bucket-policy.json" rows={26} warnings={out.warn.map((w) => t[`w_${w}`])} />
          <CodeOut value={out.cli} c={c} label={t.cli} rows={2} />
        </>
      }
    />
  );
}

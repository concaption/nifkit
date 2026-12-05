"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { fmt, Panel, Stat, Stats, type ToolProps } from "./kit";
import { parse, pemBlocks } from "./_security-2/asn1";
import { keyLabel, parseCert, parseCsr, parseSpki } from "./_security-2/x509";
import { TextFile } from "./_security-2/ui";

type Status = "vulnerable" | "legacy" | "reduced" | "safe" | "hybrid";
type Role = "kx" | "sig" | "cipher" | "hash" | "proto";
type Rule = { id: string; label: string; role: Role; status: Status; re: RegExp };

const B = "(?<![A-Z0-9])";
const E = "(?![A-Z0-9])";
const r = (s: string) => new RegExp(`${B}(?:${s})${E}`, "gi");
const RULES: Rule[] = [
  // post-quantum and hybrids first
  { id: "x25519mlkem", label: "X25519MLKEM768 (hybrid)", role: "kx", status: "hybrid", re: r("X25519MLKEM768|SECP256R1MLKEM768|SECP384R1MLKEM1024|X25519KYBER768(?:DRAFT00)?|MLKEM768X25519-SHA256") },
  { id: "sntrup", label: "sntrup761x25519 (hybrid)", role: "kx", status: "hybrid", re: r("SNTRUP761X25519-SHA512(?:@OPENSSH\\.COM)?") },
  { id: "mlkem", label: "ML-KEM", role: "kx", status: "safe", re: r("ML-?KEM-?(?:512|768|1024)|KYBER(?:512|768|1024)?") },
  { id: "mldsa", label: "ML-DSA", role: "sig", status: "safe", re: r("ML-?DSA-?(?:44|65|87)|DILITHIUM[235]?") },
  { id: "slhdsa", label: "SLH-DSA / SPHINCS+", role: "sig", status: "safe", re: r("SLH-?DSA[-A-Z0-9]*|SPHINCS\\+?[-A-Z0-9]*") },
  { id: "falcon", label: "FN-DSA (Falcon)", role: "sig", status: "safe", re: r("FN-?DSA|FALCON-?(?:512|1024)?") },
  { id: "lms", label: "LMS / XMSS (hash-based)", role: "sig", status: "safe", re: r("LMS|HSS|XMSS(?:MT)?") },
  // classical public key
  { id: "x25519", label: "X25519", role: "kx", status: "vulnerable", re: r("X25519|CURVE25519(?:-SHA256(?:@LIBSSH\\.ORG)?)?") },
  { id: "x448", label: "X448", role: "kx", status: "vulnerable", re: r("X448|CURVE448") },
  { id: "ecdh", label: "ECDH / ECDHE", role: "kx", status: "vulnerable", re: r("ECDHE|ECDH|EECDH|ECDH-SHA2-NISTP(?:256|384|521)") },
  { id: "dh", label: "Diffie-Hellman (finite field)", role: "kx", status: "vulnerable", re: r("DHE|EDH|FFDHE(?:2048|3072|4096|6144|8192)|DIFFIE-HELLMAN-GROUP[-A-Z0-9]*") },
  { id: "rsakx", label: "RSA key transport", role: "kx", status: "vulnerable", re: r("TLS_RSA_WITH|RSA-OAEP(?:-256)?|RSA1_5|kRSA") },
  { id: "curves", label: "NIST curves (P-256/384/521)", role: "kx", status: "vulnerable", re: r("SECP(?:256|384|521)R1|PRIME256V1|P-?(?:256|384|521)|NISTP(?:256|384|521)") },
  { id: "rsa", label: "RSA signatures", role: "sig", status: "vulnerable", re: r("RSA|SSH-RSA|RSA-SHA2-(?:256|512)|RSASSA-PSS|RS(?:256|384|512)|PS(?:256|384|512)|SHA(?:1|256|384|512)WITHRSA") },
  { id: "ecdsa", label: "ECDSA", role: "sig", status: "vulnerable", re: r("ECDSA|ECDSA-SHA2-NISTP(?:256|384|521)|ES(?:256|384|512|256K)") },
  { id: "eddsa", label: "EdDSA (Ed25519 / Ed448)", role: "sig", status: "vulnerable", re: r("ED25519|ED448|SSH-ED25519|EDDSA") },
  { id: "dsa", label: "DSA", role: "sig", status: "legacy", re: r("DSA|SSH-DSS|DSS") },
  // symmetric
  { id: "aes256", label: "AES-256", role: "cipher", status: "safe", re: r("AES-?256(?:-(?:GCM|CBC|CTR|CCM))?|AES256(?:-(?:GCM|CTR|CBC))?(?:@OPENSSH\\.COM)?|AES_256_(?:GCM|CBC|CCM)(?:_8)?|A256(?:GCM|KW|CBC-HS512)") },
  { id: "chacha", label: "ChaCha20-Poly1305", role: "cipher", status: "safe", re: r("CHACHA20(?:-POLY1305)?(?:@OPENSSH\\.COM)?|CHACHA20_POLY1305(?:_SHA256)?") },
  { id: "aes128", label: "AES-128", role: "cipher", status: "reduced", re: r("AES-?128(?:-(?:GCM|CBC|CTR|CCM))?|AES128(?:-(?:GCM|CTR|CBC))?(?:@OPENSSH\\.COM)?|AES_128_(?:GCM|CBC|CCM)(?:_8)?|A128(?:GCM|KW|CBC-HS256)") },
  { id: "aes192", label: "AES-192", role: "cipher", status: "reduced", re: r("AES-?192(?:-CTR)?|AES_192_(?:GCM|CBC)") },
  { id: "3des", label: "3DES", role: "cipher", status: "legacy", re: r("3DES|DES-CBC3|DES-EDE3(?:-CBC)?|3DES-CBC|TRIPLEDES") },
  { id: "rc4", label: "RC4", role: "cipher", status: "legacy", re: r("RC4|ARCFOUR(?:128|256)?") },
  { id: "des", label: "DES", role: "cipher", status: "legacy", re: r("DES|DES-CBC") },
  // hashes and MACs
  { id: "sha512", label: "SHA-384 / SHA-512 / SHA-3", role: "hash", status: "safe", re: r("SHA-?(?:384|512)|SHA3-?(?:256|384|512)|HMAC-SHA2-512(?:-ETM@OPENSSH\\.COM)?|HS(?:384|512)") },
  { id: "sha256", label: "SHA-256", role: "hash", status: "safe", re: r("SHA-?256|HMAC-SHA2-256(?:-ETM@OPENSSH\\.COM)?|HS256|UMAC-128(?:-ETM)?@OPENSSH\\.COM") },
  { id: "sha1", label: "SHA-1", role: "hash", status: "legacy", re: r("SHA-?1|HMAC-SHA1(?:-ETM@OPENSSH\\.COM)?|SHA1WITH[A-Z]+") },
  { id: "md5", label: "MD5", role: "hash", status: "legacy", re: r("MD5|HMAC-MD5[-A-Z0-9@.]*") },
  // protocols
  { id: "tls13", label: "TLS 1.3", role: "proto", status: "safe", re: r("TLSV1\\.3|TLS1\\.3|TLS 1\\.3") },
  { id: "tls12", label: "TLS 1.2", role: "proto", status: "reduced", re: r("TLSV1\\.2|TLS1\\.2|TLS 1\\.2") },
  { id: "tlsold", label: "TLS 1.0 / 1.1 / SSL", role: "proto", status: "legacy", re: r("TLSV1(?:\\.[01])?|TLS1\\.[01]|SSLV[23]") },
];

type Hit = { rule: Rule; count: number; where: Set<string> };

function analyse(text: string, srcLabel: (k: string, v?: string) => string) {
  const hits = new Map<string, Hit>();
  const add = (rule: Rule, where: string) => {
    const h = hits.get(rule.id) ?? { rule, count: 0, where: new Set<string>() };
    h.count++;
    if (h.where.size < 4) h.where.add(where);
    hits.set(rule.id, h);
  };
  const byId = (id: string) => RULES.find((x) => x.id === id)!;
  // structured inputs
  for (const b of pemBlocks(text)) {
    try {
      if (b.label === "CERTIFICATE" || b.label === "CERTIFICATE REQUEST") {
        const x = b.label === "CERTIFICATE" ? parseCert(b.der) : parseCsr(b.der);
        const cn = x.subject.find((a) => a.type === "CN")?.value ?? "";
        const where = srcLabel(b.label === "CERTIFICATE" ? "cert" : "csr", cn);
        for (const s of [keyLabel(x.key), x.sigAlg]) for (const rule of RULES) if (new RegExp(rule.re.source, "i").test(s.replace(/ with /i, " "))) add(rule, where);
        if (x.key.algorithm === "EC" && x.key.curve) add(byId("ecdsa"), where);
      } else if (/PUBLIC KEY|PRIVATE KEY/.test(b.label)) {
        const label = /RSA/.test(b.label) ? "RSA" : /EC /.test(b.label) ? "ECDSA" : b.label === "PUBLIC KEY" ? keyLabel(parseSpki(parse(b.der))) : "";
        for (const rule of RULES) if (label && new RegExp(rule.re.source, "i").test(label)) add(rule, srcLabel("key"));
      }
    } catch {
      /* ignore broken block */
    }
  }
  const stripped = text.replace(/-----BEGIN ([A-Z ]+)-----[\s\S]*?-----END \1-----/g, "");
  for (const m of stripped.matchAll(/eyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g)) {
    try {
      const h = JSON.parse(atob(m[0].split(".")[0].replace(/-/g, "+").replace(/_/g, "/")));
      const alg = String(h.alg ?? "");
      for (const rule of RULES) if (new RegExp(rule.re.source, "i").test(alg)) add(rule, srcLabel("jwt", alg));
      if (h.enc) for (const rule of RULES) if (new RegExp(rule.re.source, "i").test(String(h.enc))) add(rule, srcLabel("jwt", String(h.enc)));
    } catch {
      /* not a JWT */
    }
  }
  const noJwt = stripped.replace(/eyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g, "");
  const lines = noJwt.split("\n");
  lines.forEach((line, i) => {
    let rest = line;
    for (const rule of RULES) {
      rest = rest.replace(rule.re, (m) => {
        add(rule, srcLabel("line", `${i + 1}: ${m}`));
        return " ".repeat(m.length);
      });
    }
  });
  const order: Status[] = ["vulnerable", "legacy", "reduced", "hybrid", "safe"];
  return [...hits.values()].sort((a, b) => order.indexOf(a.rule.status) - order.indexOf(b.rule.status));
}

const SAMPLE = `# nginx
ssl_protocols TLSv1.2 TLSv1.3;
ssl_ciphers ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES256-GCM-SHA384:DHE-RSA-CHACHA20-POLY1305;
ssl_ecdh_curve X25519MLKEM768:X25519:prime256v1;

# sshd_config
KexAlgorithms sntrup761x25519-sha512@openssh.com,curve25519-sha256,diffie-hellman-group14-sha256
HostKeyAlgorithms ssh-ed25519,rsa-sha2-512
Ciphers chacha20-poly1305@openssh.com,aes256-gcm@openssh.com
MACs hmac-sha2-256-etm@openssh.com,hmac-sha1

# JWT
eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxIn0.c2ln`;

const VARIANT = { vulnerable: "error", legacy: "error", reduced: "warning", hybrid: "success", safe: "success" } as const;

export default function QuantumSafeChecker({ t, c }: ToolProps) {
  const [text, setText] = useState("");
  const hits = useMemo(() => (text.trim() ? analyse(text, (k, v) => fmt(t[`src_${k}`], { v: v ?? "" })) : []), [text, t]);
  const n = (s: Status) => hits.filter((h) => h.rule.status === s).length;
  const kx = hits.filter((h) => h.rule.role === "kx");
  const pqKx = kx.some((h) => h.rule.status === "hybrid" || h.rule.status === "safe");
  const sig = hits.filter((h) => h.rule.role === "sig");
  const pqSig = sig.some((h) => h.rule.status === "safe");
  return (
    <div className="space-y-4">
      <TextFile id="qs-in" label={t.input} value={text} set={setText} c={c} accept=".conf,.cfg,.txt,.pem,.crt,.cer,.pub,.json,.yaml,.yml,text/plain" binaryLabel="CERTIFICATE" openLabel={t.open} placeholder={t.placeholder} sample={SAMPLE} sampleLabel={t.sample} rows={10} />
      {text.trim() && (
        hits.length ? (
          <>
            <Stats>
              <Stat label={t.vulnerable} value={n("vulnerable")} />
              <Stat label={t.legacyN} value={n("legacy")} />
              <Stat label={t.reducedN} value={n("reduced")} />
              <Stat label={t.safeN} value={n("safe") + n("hybrid")} />
            </Stats>
            <Panel className="space-y-2 text-sm">
              <p className={pqKx ? "text-semantic-success" : kx.length ? "text-semantic-error" : "text-text-secondary"}>{pqKx ? t.kxOk : kx.length ? t.kxBad : t.kxNone}</p>
              <p className={pqSig ? "text-semantic-success" : sig.length ? "text-semantic-warning" : "text-text-secondary"}>{pqSig ? t.sigOk : sig.length ? t.sigBad : t.sigNone}</p>
            </Panel>
            <Panel className="overflow-x-auto">
              <table className="w-full min-w-[36rem] text-sm">
                <thead>
                  <tr className="text-text-secondary">
                    <th className="py-1.5 text-start font-medium">{t.algorithm}</th>
                    <th className="py-1.5 text-start font-medium">{t.role}</th>
                    <th className="py-1.5 text-start font-medium">{t.status}</th>
                    <th className="py-1.5 text-start font-medium">{t.foundIn}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {hits.map((h) => (
                    <tr key={h.rule.id} className="align-top">
                      <td className="py-2 pe-3 font-medium text-text-primary">
                        {h.rule.label}
                        <span className="block text-xs font-normal text-text-tertiary">{t[`why_${h.rule.status}_${h.rule.role}`] ?? t[`why_${h.rule.status}`]}</span>
                      </td>
                      <td className="py-2 pe-3 text-text-secondary">{t[`role_${h.rule.role}`]}</td>
                      <td className="py-2 pe-3">
                        <Badge variant={VARIANT[h.rule.status]}>{t[`st_${h.rule.status}`]}</Badge>
                      </td>
                      <td className="py-2 font-mono text-[12px] text-text-secondary" dir="ltr">
                        {[...h.where].join("\n")}
                        {h.count > h.where.size && <span className="block font-sans text-text-tertiary">{fmt(t.more, { n: h.count - h.where.size })}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          </>
        ) : (
          <p className="text-sm text-text-secondary">{t.nothing}</p>
        )
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}

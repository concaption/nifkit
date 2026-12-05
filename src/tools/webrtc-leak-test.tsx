"use client";
import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ShieldCheck, ShieldAlert, Shield } from "@/components/icons";
import { cn } from "@/lib/utils";
import { CopyButton, ErrorText, fmt, type ToolProps } from "./kit";
import { getJson } from "./_life-sc/store";

type Cand = { ip: string; port: string; proto: string; type: string };
type Kind = "mdns" | "private" | "public" | "v6";

function kindOf(ip: string): Kind {
  if (ip.endsWith(".local")) return "mdns";
  if (ip.includes(":")) {
    const l = ip.toLowerCase();
    if (l.startsWith("fe80") || l.startsWith("fc") || l.startsWith("fd") || l === "::1") return "private";
    return "v6";
  }
  const [a, b] = ip.split(".").map(Number);
  if (a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127)) return "private";
  return "public";
}

/** Collect ICE candidates through public STUN servers. */
async function gather(timeoutMs = 6000): Promise<Cand[]> {
  const pc = new RTCPeerConnection({ iceServers: [{ urls: ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"] }] });
  const out: Cand[] = [];
  const seen = new Set<string>();
  const add = (line: string) => {
    // candidate:<foundation> <component> <protocol> <priority> <address> <port> typ <type> ...
    const p = line.replace(/^a=/, "").split(" ");
    if (p.length < 8) return;
    const c = { ip: p[4], port: p[5], proto: p[2].toLowerCase(), type: p[7] };
    const k = `${c.ip}|${c.type}|${c.proto}`;
    if (!seen.has(k)) {
      seen.add(k);
      out.push(c);
    }
  };
  try {
    pc.createDataChannel("probe");
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, timeoutMs);
      pc.onicecandidate = (e) => {
        if (e.candidate?.candidate) add(e.candidate.candidate);
        else if (!e.candidate) {
          clearTimeout(timer);
          resolve();
        }
      };
      pc.onicegatheringstatechange = () => {
        if (pc.iceGatheringState === "complete") {
          clearTimeout(timer);
          resolve();
        }
      };
      pc.createOffer()
        .then((o) => pc.setLocalDescription(o))
        .catch(() => resolve());
    });
    // Some browsers only list candidates in the final SDP.
    for (const l of pc.localDescription?.sdp.split(/\r?\n/) ?? []) if (l.startsWith("a=candidate:")) add(l);
  } finally {
    pc.close();
  }
  return out;
}

export default function WebrtcLeakTest({ t, c }: ToolProps) {
  const [busy, setBusy] = useState(false);
  const [cands, setCands] = useState<Cand[] | null>(null);
  const [http, setHttp] = useState<{ v4?: string; v6?: string }>({});
  const [err, setErr] = useState("");

  const run = async () => {
    setBusy(true);
    setErr("");
    setCands(null);
    try {
      if (typeof RTCPeerConnection === "undefined") {
        setCands([]);
        setErr(t.noWebrtc);
      } else {
        const [list, v4, v6] = await Promise.all([
          gather(),
          getJson<{ ip: string }>("https://api.ipify.org?format=json").then((j) => j.ip).catch(() => undefined),
          getJson<{ ip: string }>("https://api64.ipify.org?format=json").then((j) => j.ip).catch(() => undefined),
        ]);
        setHttp({ v4, v6: v6 && v6 !== v4 ? v6 : undefined });
        setCands(list);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const httpIps = [http.v4, http.v6].filter(Boolean) as string[];
  const exposed = (cands ?? []).filter((x) => x.type !== "relay");
  const publicIps = [...new Set(exposed.filter((x) => kindOf(x.ip) === "public" || kindOf(x.ip) === "v6").map((x) => x.ip))];
  const localIps = [...new Set(exposed.filter((x) => kindOf(x.ip) === "private").map((x) => x.ip))];
  const mdns = exposed.some((x) => kindOf(x.ip) === "mdns");
  const leaked = publicIps.filter((ip) => httpIps.length > 0 && !httpIps.includes(ip));
  const verdict = !cands ? null : cands.length === 0 ? "blocked" : leaked.length ? "leak" : localIps.length ? "local" : "ok";
  const tone = { blocked: "success", ok: "success", local: "warning", leak: "error" } as const;
  const report = cands
    ? [`${t.httpIp}: ${httpIps.join(", ") || "-"}`, `${t.webrtcPublic}: ${publicIps.join(", ") || "-"}`, `${t.webrtcLocal}: ${localIps.join(", ") || (mdns ? t.hidden : "-")}`, `${t.verdict}: ${verdict ? t[`v_${verdict}`] : ""}`].join("\n")
    : "";

  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 flex-1 basis-64 text-sm text-text-secondary">{t.intro}</p>
        <Button variant="primary" className="gap-1.5" isLoading={busy} onClick={run}>
          <Shield size={16} aria-hidden="true" />
          {cands ? t.again : t.run}
        </Button>
      </div>
      <ErrorText msg={err} />
      {verdict && (
        <div
          aria-live="polite"
          className={cn(
            "flex items-start gap-3 rounded-2xl border px-5 py-5",
            tone[verdict] === "success" && "border-semantic-success/40 bg-semantic-success/10",
            tone[verdict] === "warning" && "border-semantic-warning/40 bg-semantic-warning/10",
            tone[verdict] === "error" && "border-semantic-error/40 bg-semantic-error/10",
          )}
        >
          {tone[verdict] === "error" ? <ShieldAlert size={28} aria-hidden="true" className="shrink-0 text-semantic-error" /> : <ShieldCheck size={28} aria-hidden="true" className={cn("shrink-0", tone[verdict] === "success" ? "text-semantic-success" : "text-semantic-warning")} />}
          <div className="min-w-0">
            <div className="text-lg font-semibold text-text-primary">{t[`v_${verdict}`]}</div>
            <p className="mt-1 text-sm text-text-secondary">{fmt(t[`d_${verdict}`], { ip: leaked.join(", ") })}</p>
          </div>
        </div>
      )}
      {cands && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="panel space-y-2 text-sm">
            <div className="font-medium text-text-primary">{t.httpIp}</div>
            {httpIps.length ? (
              httpIps.map((ip) => (
                <div key={ip} className="font-mono text-text-primary [overflow-wrap:anywhere]" dir="ltr">
                  {ip}
                </div>
              ))
            ) : (
              <p className="text-text-tertiary">{t.httpFail}</p>
            )}
            <p className="text-xs text-text-tertiary">{t.httpHint}</p>
          </div>
          <div className="panel space-y-2 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-text-primary">{fmt(t.found, { n: cands.length })}</span>
              <CopyButton text={report} c={c} />
            </div>
            {cands.length === 0 ? (
              <p className="text-text-tertiary">{t.none}</p>
            ) : (
              <ul className="space-y-1.5">
                {cands.map((x, i) => {
                  const k = kindOf(x.ip);
                  return (
                    <li key={i} className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-text-primary [overflow-wrap:anywhere]" dir="ltr">
                        {x.ip}
                      </span>
                      <span className="flex gap-1.5">
                        <Badge variant={k === "mdns" ? "success" : k === "private" ? "warning" : leaked.includes(x.ip) ? "error" : "info"}>{t[`k_${k}`]}</Badge>
                        <Badge>{`${x.type} · ${x.proto}`}</Badge>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
      <p className="text-xs text-text-tertiary">{t.service}</p>
    </div>
  );
}

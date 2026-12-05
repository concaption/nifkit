"use client";
import { useCallback, useState } from "react";
import { Check, Controls, Segmented, type ToolProps } from "./kit";
import { ListValidator, type ListRow } from "./_dev-validate/ui";
import { classify, expand6, fmt4, fmtIp, parse4, parseIp, reverseName } from "./_network/ip";

const SAMPLE = `192.168.1.10
8.8.8.8
10.0.0.256
172.16.5.4
127.0.0.1
010.001.002.003
100.64.0.1
2001:db8::1
2606:4700:4700::1111
fe80::1%eth0
::ffff:192.0.2.128
2001:0db8:0000:0000:0000:ff00:0042:8329
1::2::3
203.0.113.7/24`;

export default function IpAddressValidator({ t, c }: ToolProps) {
  const [family, setFamily] = useState<"any" | "4" | "6">("any");
  const [allowCidr, setAllowCidr] = useState(true);
  const [leading, setLeading] = useState(false);
  const validate = useCallback(
    (entry: string): ListRow => {
      const bad = (reason: string): ListRow => ({ input: entry, ok: false, reason, cells: ["", "", ""] });
      let s = entry.trim();
      let prefix: number | null = null;
      const slash = s.indexOf("/");
      if (slash >= 0) {
        if (!allowCidr) return bad(t.r_cidr);
        const p = s.slice(slash + 1);
        s = s.slice(0, slash);
        if (!/^\d{1,3}$/.test(p)) return bad(t.r_prefix);
        prefix = Number(p);
      }
      const notes: string[] = [];
      let p = parseIp(s, true);
      if (!p && !s.includes(":")) {
        const loose = parse4(s, false);
        if (loose != null) {
          if (!leading) return bad(t.r_leadingZero);
          p = { v: 4, n: loose };
          notes.push(t.r_leadingNote);
        }
      }
      if (!p) {
        if (s.includes(":")) return bad(s.split("::").length > 2 ? t.r_doubleColon : t.r_v6);
        const parts = s.split(".");
        if (parts.length !== 4) return bad(t.r_octets);
        if (parts.some((x) => /^\d+$/.test(x) && Number(x) > 255)) return bad(t.r_range);
        return bad(t.r_v4);
      }
      if (family !== "any" && String(p.v) !== family) return bad(family === "4" ? t.r_notV4 : t.r_notV6);
      if (prefix != null && prefix > (p.v === 4 ? 32 : 128)) return bad(t.r_prefix);
      const kind = classify(p);
      const norm = fmtIp(p.v, p.n) + (p.zone ? `%${p.zone}` : "") + (prefix != null ? `/${prefix}` : "");
      if (norm !== entry.trim() && !notes.length) notes.push(t.r_notNormal);
      const details: [string, string][] = [
        [t.normalized, norm],
        [t.family, `IPv${p.v}`],
        [t.type, t[`k_${kind}`] ?? kind],
        [t.scope, ["public"].includes(kind) ? t.global : t.notGlobal],
      ];
      if (p.v === 6) {
        details.push([t.expanded, expand6(p.n)]);
        if (kind === "mapped" || kind === "nat64" || kind === "compat") details.push([t.embedded, fmt4(p.n & 0xffffffffn)]);
        if (p.zone) details.push([t.zone, p.zone]);
      } else {
        details.push([t.integer, p.n.toString()], ["Hex", "0x" + p.n.toString(16).padStart(8, "0").toUpperCase()], [t.mapped, `::ffff:${fmt4(p.n)}`]);
      }
      details.push([t.reverse, reverseName(p)]);
      return { input: entry, ok: true, warn: notes.length > 0 && notes[0] !== t.r_notNormal, reason: notes.join(" ") || undefined, cells: [`IPv${p.v}`, t[`k_${kind}`] ?? kind, norm], details };
    },
    [t, family, allowCidr, leading],
  );
  return (
    <ListValidator
      t={t}
      c={c}
      id="ip-validator-in"
      sample={SAMPLE}
      validate={validate}
      headers={[t.family, t.type, t.normalized]}
      filename="ip-addresses"
      placeholder={t.placeholder}
      controls={
        <Controls>
          <Segmented value={family} onChange={setFamily} label={t.family} showLabel options={[{ value: "any", label: t.any }, { value: "4", label: "IPv4" }, { value: "6", label: "IPv6" }]} />
          <Check label={t.optCidr} v={allowCidr} set={setAllowCidr} />
          <Check label={t.optLeading} v={leading} set={setLeading} />
        </Controls>
      }
    />
  );
}

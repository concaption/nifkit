"use client";
import { useCallback, useState } from "react";
import { Check, Controls, fmt, type ToolProps } from "./kit";
import { ListValidator, type ListRow } from "./_dev-validate/ui";

const SAMPLE = `550e8400-e29b-41d4-a716-446655440000
c232ab00-9414-11ec-b3c8-9f6bdeced846
1ec9414c-232a-6b00-b3c8-9e6bdeced846
017f22e2-79b0-7cc3-98c4-dc0c0c07398f
{F81D4FAE-7DEC-11D0-A765-00A0C91E6BF6}
urn:uuid:6ba7b810-9dad-11d1-80b4-00c04fd430c8
00000000-0000-0000-0000-000000000000
ffffffff-ffff-ffff-ffff-ffffffffffff
550e8400e29b41d4a716446655440000
550e8400-e29b-41d4-a716-44665544000
zzze8400-e29b-41d4-a716-446655440000`;

const GREG = 0x01b21dd213814000n; // 100 ns intervals between 1582-10-15 and 1970-01-01

function variantOf(n: number) {
  if ((n & 0x8) === 0) return "ncs";
  if ((n & 0xc) === 0x8) return "rfc";
  if ((n & 0xe) === 0xc) return "ms";
  return "future";
}

function iso(ms: number) {
  const d = new Date(ms);
  return isNaN(d.getTime()) ? "" : d.toISOString();
}

export default function UuidValidator({ t, c }: ToolProps) {
  const [strict, setStrict] = useState(false);
  const validate = useCallback(
    (entry: string): ListRow => {
      const raw = entry.trim();
      const bad = (reason: string): ListRow => ({ input: entry, ok: false, reason, cells: ["", "", ""] });
      let s = raw.replace(/^urn:uuid:/i, "");
      if (/^\{.*\}$/.test(s)) s = s.slice(1, -1);
      const canonical = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
      const compact = /^[0-9a-f]{32}$/i.test(s);
      if (!canonical && !compact) {
        const hex = s.replace(/-/g, "");
        if (/[^0-9a-f-]/i.test(s)) return bad(t.u_chars);
        if (hex.length !== 32) return bad(fmt(t.u_length, { n: hex.length }));
        return bad(t.u_groups);
      }
      const hex = s.replace(/-/g, "").toLowerCase();
      const notes: string[] = [];
      if (strict && (!canonical || s !== s.toLowerCase() || raw !== s)) return bad(t.u_notCanonical);
      if (!canonical) notes.push(t.u_noHyphens);
      else if (s !== s.toLowerCase()) notes.push(t.u_upper);
      const formatted = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
      const nil = /^0{32}$/.test(hex);
      const max = /^f{32}$/.test(hex);
      const version = parseInt(hex[12], 16);
      const variant = variantOf(parseInt(hex[16], 16));
      let ts = "";
      let clockSeq = "";
      let node = "";
      if (variant === "rfc") {
        if (version === 1 || version === 6) {
          const tl = hex.slice(0, 8),
            tm = hex.slice(8, 12),
            th = hex.slice(13, 16);
          const ticks = version === 1 ? BigInt("0x" + th + tm + tl) : BigInt("0x" + hex.slice(0, 12) + hex.slice(13, 16));
          ts = iso(Number((ticks - GREG) / 10000n));
          clockSeq = String(parseInt(hex.slice(16, 20), 16) & 0x3fff);
          node = hex.slice(20).match(/../g)!.join(":");
          if (parseInt(hex.slice(20, 22), 16) & 1) node += ` (${t.randomNode})`;
        } else if (version === 7) ts = iso(parseInt(hex.slice(0, 12), 16));
      }
      const vName = nil ? t.nil : max ? t.max : variant !== "rfc" ? "-" : (t[`v${version}`] ? `${version} (${t[`v${version}`]})` : String(version));
      if (variant === "rfc" && !t[`v${version}`] && !nil && !max) notes.push(fmt(t.u_unknownVersion, { v: version }));
      return {
        input: entry,
        ok: true,
        warn: notes.length > 0,
        reason: notes.join(" ") || undefined,
        cells: [vName, nil || max ? "-" : t[`var_${variant}`], ts],
        details: [
          [t.canonical, formatted],
          [t.version, vName],
          [t.variant, nil || max ? "-" : t[`var_${variant}`]],
          [t.timestamp, ts],
          [t.clockSeq, clockSeq],
          [t.node, node],
          [t.urn, `urn:uuid:${formatted}`],
          [t.integer, BigInt("0x" + hex).toString()],
          ["Base64", btoa(String.fromCharCode(...hex.match(/../g)!.map((b) => parseInt(b, 16))))],
        ],
      };
    },
    [t, strict],
  );
  return (
    <ListValidator
      t={t}
      c={c}
      id="uuid-validator-in"
      sample={SAMPLE}
      validate={validate}
      headers={[t.version, t.variant, t.timestamp]}
      filename="uuids"
      placeholder={t.placeholder}
      controls={
        <Controls>
          <Check label={t.optStrict} v={strict} set={setStrict} />
        </Controls>
      }
    />
  );
}

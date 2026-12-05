"use client";
import { useCallback, useState } from "react";
import { Check, Controls, type ToolProps } from "./kit";
import { ListValidator, type ListRow } from "./_dev-validate/ui";

const SAMPLE = `https://example.com/path?q=1#top
http://localhost:3000/api
www.example.org
https://exa mple.com
ftp://files.example.net/readme.txt
https://user:pass@example.com/
https://example.com:99999/
https://münchen.de/
mailto:hello@example.com
https://bad_host.com
//cdn.example.com/lib.js`;

const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;

export default function UrlValidator({ t, c }: ToolProps) {
  const [webOnly, setWebOnly] = useState(false);
  const [addScheme, setAddScheme] = useState(true);
  const [requireTld, setRequireTld] = useState(true);
  const validate = useCallback(
    (entry: string): ListRow => {
      const bad = (reason: string): ListRow => ({ input: entry, ok: false, reason, cells: ["", "", ""] });
      let s = entry.replace(/^<|>$/g, "");
      const notes: string[] = [];
      if (/\s/.test(s)) return bad(t.u_space);
      if (/[.,;:!?)]$/.test(s) && !/\)$/.test(s.replace(/\([^)]*\)/g, ""))) notes.push(t.u_trailing);
      if (s.startsWith("//")) {
        s = "https:" + s;
        notes.push(t.u_protocolRelative);
      } else if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) {
        if (!addScheme) return bad(t.u_noScheme);
        s = "https://" + s;
        notes.push(t.u_addedScheme);
      }
      let u: URL;
      try {
        u = new URL(s);
      } catch {
        return bad(/:\d{6,}|:(6553[6-9]|655[4-9]\d|65[6-9]\d\d|6[6-9]\d{3}|[7-9]\d{4})(\/|$)/.test(s) ? t.u_port : t.u_parse);
      }
      const scheme = u.protocol.replace(/:$/, "");
      const web = scheme === "http" || scheme === "https";
      if (webOnly && !web) return bad(t.u_notWeb);
      const special = ["http", "https", "ftp", "ws", "wss", "file"].includes(scheme);
      if (special && scheme !== "file") {
        const host = u.hostname;
        if (!host) return bad(t.u_noHost);
        const isIp = IPV4.test(host) || host.startsWith("[");
        if (!isIp && host !== "localhost") {
          const labels = host.split(".");
          if (labels.some((l) => !l || l.length > 63 || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(l))) return bad(/_/.test(host) ? t.u_underscore : t.u_badHost);
          if (requireTld && labels.length < 2) return bad(t.u_noTld);
          const tld = labels[labels.length - 1];
          if (labels.length > 1 && !/^([a-z]{2,63}|xn--[a-z0-9-]{2,59})$/i.test(tld)) return bad(t.u_badTld);
        }
        if (u.username || u.password) notes.push(t.u_credentials);
        if (scheme === "http") notes.push(t.u_insecure);
        if (/xn--/.test(host) && !/xn--/.test(entry)) notes.push(t.u_idn);
      }
      const params = [...u.searchParams.keys()].length;
      return {
        input: entry,
        ok: true,
        warn: notes.length > 0,
        reason: notes.join(" ") || undefined,
        cells: [scheme, u.host, u.pathname + u.search],
        details: [
          [t.normalized, u.href],
          [t.scheme, scheme],
          [t.host, u.hostname],
          [t.port, u.port || (web ? (scheme === "https" ? "443" : "80") + " " + t.defaultPort : "")],
          [t.path, u.pathname],
          [t.query, u.search],
          [t.params, String(params)],
          [t.fragment, u.hash],
          [t.user, u.username],
          [t.origin, u.origin === "null" ? "" : u.origin],
        ],
      };
    },
    [t, webOnly, addScheme, requireTld],
  );
  return (
    <ListValidator
      t={t}
      c={c}
      id="url-validator-in"
      sample={SAMPLE}
      validate={validate}
      headers={[t.scheme, t.host, t.path]}
      filename="urls"
      placeholder={t.placeholder}
      controls={
        <Controls>
          <Check label={t.optWeb} v={webOnly} set={setWebOnly} />
          <Check label={t.optAdd} v={addScheme} set={setAddScheme} />
          <Check label={t.optTld} v={requireTld} set={setRequireTld} />
        </Controls>
      }
    />
  );
}

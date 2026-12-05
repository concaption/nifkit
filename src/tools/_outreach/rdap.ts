// RDAP domain lookups through rdap.org (it redirects to the registry's own RDAP server).
export type Rdap = {
  domain: string;
  state: "registered" | "available" | "unsupported" | "error" | "limited";
  created: Date | null;
  expires: Date | null;
  updated: Date | null;
  registrar: string | null;
  status: string[];
};

type RdapJson = {
  events?: { eventAction: string; eventDate: string }[];
  status?: string[];
  entities?: { roles?: string[]; vcardArray?: [string, [string, unknown, string, string][]] }[];
  title?: string;
  description?: string[];
};

const date = (j: RdapJson, action: string) => {
  const e = j.events?.find((x) => x.eventAction === action);
  const d = e ? new Date(e.eventDate) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

export async function rdap(domain: string, signal?: AbortSignal): Promise<Rdap> {
  const base: Rdap = { domain, state: "error", created: null, expires: null, updated: null, registrar: null, status: [] };
  try {
    const res = await fetch(`https://rdap.org/domain/${encodeURIComponent(domain)}`, { headers: { accept: "application/rdap+json, application/json" }, signal, referrerPolicy: "no-referrer" });
    if (res.status === 404) {
      const j = (await res.json().catch(() => ({}))) as RdapJson;
      const text = `${j.title ?? ""} ${(j.description ?? []).join(" ")}`;
      return { ...base, state: /no rdap service/i.test(text) ? "unsupported" : "available" };
    }
    if (res.status === 429) return { ...base, state: "limited" };
    if (!res.ok) return base;
    const j = (await res.json()) as RdapJson;
    const reg = j.entities?.find((e) => e.roles?.includes("registrar"));
    const fn = reg?.vcardArray?.[1]?.find((x) => x[0] === "fn")?.[3] ?? null;
    return { ...base, state: "registered", created: date(j, "registration"), expires: date(j, "expiration"), updated: date(j, "last changed"), registrar: fn, status: j.status ?? [] };
  } catch {
    return base;
  }
}

// RDAP (the JSON successor of WHOIS) lookups through rdap.org, which redirects to the authoritative registry.
type Vcard = [string, Record<string, unknown>, string, unknown][];
export type RdapEntity = { roles?: string[]; vcardArray?: ["vcard", Vcard]; publicIds?: { type: string; identifier: string }[]; entities?: RdapEntity[]; handle?: string };
export type Rdap = {
  objectClassName?: string;
  ldhName?: string;
  unicodeName?: string;
  handle?: string;
  name?: string;
  startAddress?: string;
  endAddress?: string;
  country?: string;
  type?: string;
  status?: string[];
  events?: { eventAction: string; eventDate: string }[];
  entities?: RdapEntity[];
  nameservers?: { ldhName: string }[];
  secureDNS?: { delegationSigned?: boolean };
  links?: { rel: string; href: string; type?: string }[];
  port43?: string;
  errorCode?: number;
  title?: string;
  description?: string[];
};

export async function rdapFetch(url: string, signal?: AbortSignal): Promise<{ data: Rdap; url: string }> {
  const res = await fetch(url, { headers: { accept: "application/rdap+json, application/json" }, signal, credentials: "omit", referrerPolicy: "no-referrer" });
  if (res.status === 404) throw Object.assign(new Error("404"), { code: 404 });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return { data: (await res.json()) as Rdap, url: res.url };
}

export function vcardField(e: RdapEntity | undefined, field: string): string {
  const v = e?.vcardArray?.[1]?.find((x) => x[0] === field);
  if (!v) return "";
  const val = v[3];
  if (Array.isArray(val)) return val.filter(Boolean).join(", ");
  return String(val ?? "");
}

export function findEntity(list: RdapEntity[] | undefined, role: string): RdapEntity | undefined {
  for (const e of list ?? []) {
    if (e.roles?.includes(role)) return e;
    const inner = findEntity(e.entities, role);
    if (inner) return inner;
  }
  return undefined;
}

export function eventDate(d: Rdap, action: string) {
  return d.events?.find((e) => e.eventAction === action)?.eventDate ?? "";
}

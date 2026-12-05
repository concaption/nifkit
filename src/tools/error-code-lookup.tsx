"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, fmt, type ToolProps } from "./kit";
import { BrowseTable, HitCard, QueryBox, type Hit } from "./_debug/CodeUi";
import { EXIT, HTTP, MYSQL, ORA, SIGNALS, SQLSTATE, SQLSTATE_CLASS, type Code } from "./_debug/codes";
import { ERRNO, errnoHits } from "./_debug/errno";
import { hex8, HRESULT, NTSTATUS, WIN32, winHits } from "./_debug/winerr";

type Fam = "auto" | "http" | "errno" | "windows" | "ora" | "sqlstate" | "mysql" | "exit";

const find = (tbl: Code[], k: string) => tbl.find((x) => x[0].toUpperCase() === k.toUpperCase() || x[1].toUpperCase() === k.toUpperCase());

function lookup(q: string, fam: Fam, t: Record<string, string>): Hit[] {
  const out: Hit[] = [];
  const seen = new Set<string>();
  const add = (h: Hit) => {
    const k = `${h.family}|${h.code}|${h.name}`;
    if (!seen.has(k)) {
      seen.add(k);
      out.push(h);
    }
  };
  const on = (f: Fam) => fam === "auto" || fam === f;
  const toks = [...new Set(q.match(/ORA-\d{1,5}|0x[0-9a-f]+|\b[0-9A-Z]{5}\b|-?\d+|[A-Za-z_][A-Za-z0-9_]{2,}/gi) ?? [])];
  for (const raw of toks) {
    const tk = raw.trim();
    // Oracle
    if (on("ora")) {
      const m = /^ORA-?(\d{1,5})$/i.exec(tk) ?? (fam === "ora" && /^(\d{1,5})$/.exec(tk));
      if (m) {
        const id = `ORA-${m[1].padStart(5, "0")}`;
        const x = find(ORA, id);
        add(x ? { family: "Oracle", code: x[0], name: x[1], meaning: x[2], hint: x[3], variant: "error" } : { family: "Oracle", code: id, name: "", meaning: t.notInTable, variant: "warning" });
        continue;
      }
    }
    // SQLSTATE: 5 characters, class + subclass
    if (on("sqlstate") && /^[0-9A-Z]{5}$/i.test(tk) && (fam === "sqlstate" || /[A-Z]/i.test(tk) || /^(0[0-9]|2[0-9]|4[02]|5[3-8])\d{3}$/.test(tk))) {
      const x = find(SQLSTATE, tk);
      const cls = SQLSTATE_CLASS[tk.slice(0, 2).toUpperCase()];
      if (x) add({ family: "SQLSTATE", code: x[0], name: x[1], meaning: x[2], hint: cls ? fmt(t.sqlClass, { c: tk.slice(0, 2).toUpperCase(), name: cls }) : undefined, variant: "error" });
      else if (cls) add({ family: "SQLSTATE", code: tk.toUpperCase(), name: "", meaning: fmt(t.sqlClass, { c: tk.slice(0, 2).toUpperCase(), name: cls }), variant: "warning" });
      if (x || cls) continue;
    }
    const isNum = /^-?\d+$/.test(tk);
    const n = isNum ? Number(tk) : NaN;
    if (on("http") && isNum && n >= 100 && n <= 599) {
      const x = find(HTTP, tk);
      if (x) add({ family: "HTTP", code: x[0], name: x[1], meaning: x[2], hint: x[3], variant: n >= 500 ? "error" : n >= 400 ? "warning" : "success" });
      else if (fam === "http") add({ family: "HTTP", code: tk, name: ["", "Informational", "Success", "Redirection", "Client error", "Server error"][Math.floor(n / 100)], meaning: t.notInTable, variant: "warning" });
    }
    if (on("mysql") && ((isNum && n >= 1000 && n <= 4000) || /^(ER|CR)_/i.test(tk))) {
      const x = find(MYSQL, tk);
      if (x) add({ family: "MySQL", code: x[0], name: x[1], meaning: x[2], variant: "error" });
    }
    if (on("exit") && isNum && n >= 0 && n <= 255) {
      const x = find(EXIT, tk);
      if (x) add({ family: t.exitFam, code: x[0], name: x[1], meaning: x[2], variant: n === 0 ? "success" : "warning" });
      else if (n > 128 && n < 160) {
        const s = find(SIGNALS, String(n - 128));
        if (s) add({ family: t.exitFam, code: tk, name: `128 + ${n - 128} (${s[1]})`, meaning: s[2], variant: "warning" });
      }
    }
    if (on("exit") && (/^SIG[A-Z]+$/i.test(tk) || (fam === "exit" && isNum))) {
      const s = find(SIGNALS, tk);
      if (s) add({ family: t.signalFam, code: s[0], name: s[1], meaning: s[2], variant: "warning" });
    }
    if (on("errno") && (fam === "errno" || (isNum && Math.abs(n) <= 133 && Math.abs(n) > 0) || /^E[A-Z0-9]+$/.test(tk))) {
      for (const h of errnoHits(tk)) add(h);
    }
    if (on("windows") && (fam === "windows" || /^0x/i.test(tk) || (isNum && (n < -1000 || n > 0xffff || (n > 0 && n < 16000))) || /^(ERROR|STATUS|E|S|WSA|RPC|SEC|CERT|CO|DISP|DXGI)_/i.test(tk))) {
      for (const w of winHits(tk)) {
        if (w.derived === "unknown") continue;
        add({ family: w.family, code: w.family === "Win32" ? String(w.value) : hex8(w.value), name: w.name, meaning: w.meaning, variant: "info" });
      }
    }
  }
  return out;
}

export default function ErrorCodeLookup({ t, c }: ToolProps) {
  const [q, setQ] = useState("");
  const [fam, setFam] = useState<Fam>("auto");
  const [browse, setBrowse] = useState<Exclude<Fam, "auto">>("http");
  const dq = useDeferredValue(q);
  const hits = useMemo(() => lookup(dq, fam, t), [dq, fam, t]);
  const rows = useMemo(() => {
    switch (browse) {
      case "http":
        return HTTP.map((x) => [x[0], x[1], x[2]]);
      case "errno":
        return ERRNO.map((x) => [String(x[0]), x[1], x[2]]);
      case "windows":
        return [...WIN32.map((x) => [String(x[0]), x[1], x[2]]), ...HRESULT.map((x) => [hex8(x[0]), x[1], x[2]]), ...NTSTATUS.map((x) => [hex8(x[0]), x[1], x[2]])];
      case "ora":
        return ORA.map((x) => [x[0], x[1], x[2]]);
      case "sqlstate":
        return SQLSTATE.map((x) => [x[0], x[1], x[2]]);
      case "mysql":
        return MYSQL.map((x) => [x[0], x[1], x[2]]);
      case "exit":
        return [...EXIT.map((x) => [x[0], x[1], x[2]]), ...SIGNALS.map((x) => [x[0], x[1], x[2]])];
    }
  }, [browse]);
  const famOpts = [
    { value: "http", label: t.fam_http },
    { value: "errno", label: t.fam_errno },
    { value: "windows", label: t.fam_windows },
    { value: "ora", label: t.fam_ora },
    { value: "sqlstate", label: t.fam_sqlstate },
    { value: "mysql", label: t.fam_mysql },
    { value: "exit", label: t.fam_exit },
  ];
  return (
    <div className="space-y-4">
      <QueryBox id="code-q" label={t.query} value={q} onChange={setQ} placeholder={t.placeholder} examples={["502", "ECONNRESET", "0x80070005", "ORA-00942", "23505", "137"]} onExample={t.examples} c={c} />
      <Controls>
        <Select label={t.family} value={fam} onChange={(v) => setFam(v as Fam)} containerClassName="w-56" options={[{ value: "auto", label: t.auto }, ...famOpts]} />
      </Controls>
      {dq.trim() && !hits.length && <p className="text-sm text-text-secondary">{t.noMatch}</p>}
      {hits.length > 0 && (
        <div className="space-y-3">
          <p className="text-sm text-text-secondary">{fmt(hits.length > 1 && fam === "auto" ? t.foundMany : t.found, { n: hits.length })}</p>
          {hits.map((h, i) => (
            <HitCard key={i} h={h} c={c} />
          ))}
        </div>
      )}
      <h2 className="text-base font-semibold text-text-primary">{t.browse}</h2>
      <Select label={t.family} value={browse} onChange={(v) => setBrowse(v as Exclude<Fam, "auto">)} containerClassName="w-56" options={famOpts} />
      <BrowseTable rows={rows} cols={[t.colCode, t.colName, t.colMeaning]} filterLabel={t.filter} empty={t.noMatch} />
    </div>
  );
}

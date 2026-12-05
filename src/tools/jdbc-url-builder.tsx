"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, type ToolProps } from "./kit";
import { Outputs, ParamsField, ParseBox, SecretInput, TextField, dec, enc, paramsToLines, parseParamLines, type Params } from "./_database/conn";

type Db = "mysql" | "mariadb" | "postgresql" | "oracle" | "sqlserver" | "db2" | "sqlite" | "h2" | "snowflake" | "redshift" | "clickhouse";

const DBS: Record<Db, { label: string; port: string; driver: string }> = {
  mysql: { label: "MySQL", port: "3306", driver: "com.mysql.cj.jdbc.Driver" },
  mariadb: { label: "MariaDB", port: "3306", driver: "org.mariadb.jdbc.Driver" },
  postgresql: { label: "PostgreSQL", port: "5432", driver: "org.postgresql.Driver" },
  oracle: { label: "Oracle", port: "1521", driver: "oracle.jdbc.OracleDriver" },
  sqlserver: { label: "SQL Server", port: "1433", driver: "com.microsoft.sqlserver.jdbc.SQLServerDriver" },
  db2: { label: "IBM Db2", port: "50000", driver: "com.ibm.db2.jcc.DB2Driver" },
  sqlite: { label: "SQLite", port: "", driver: "org.sqlite.JDBC" },
  h2: { label: "H2", port: "9092", driver: "org.h2.Driver" },
  snowflake: { label: "Snowflake", port: "443", driver: "net.snowflake.client.jdbc.SnowflakeDriver" },
  redshift: { label: "Amazon Redshift", port: "5439", driver: "com.amazon.redshift.jdbc42.Driver" },
  clickhouse: { label: "ClickHouse", port: "8123", driver: "com.clickhouse.jdbc.ClickHouseDriver" },
};

type State = { db: Db; host: string; port: string; database: string; user: string; password: string; params: string; creds: boolean; oracleMode: "service" | "sid" | "tns"; h2Mode: "mem" | "file" | "tcp" };

const hp = (s: State) => `${s.host}${s.port ? ":" + s.port : ""}`;

function buildJdbc(s: State): string {
  const params: Params = parseParamLines(s.params);
  const cred: Params = s.creds ? ([s.user && ["user", s.user], s.password && ["password", s.password]].filter(Boolean) as Params) : [];
  const q = (p: Params) => (p.length ? "?" + p.map(([k, v]) => `${enc(k)}=${enc(v)}`).join("&") : "");
  const semi = (p: Params) => p.map(([k, v]) => `;${k}=${v}`).join("");
  switch (s.db) {
    case "mysql":
    case "mariadb":
    case "postgresql":
    case "redshift":
    case "clickhouse":
      return `jdbc:${s.db}://${hp(s)}/${s.database}${q([...cred, ...params])}`;
    case "oracle": {
      const base = s.oracleMode === "service" ? `@//${hp(s)}/${s.database}` : s.oracleMode === "sid" ? `@${s.host}:${s.port}:${s.database}` : `@${s.database}`;
      const userPart = s.creds && s.user ? `${s.user}/${s.password}` : "";
      return `jdbc:oracle:thin:${userPart}${base}${q(params)}`;
    }
    case "sqlserver":
      return `jdbc:sqlserver://${hp(s)}${s.database ? `;databaseName=${s.database}` : ""}${semi([...cred, ...params])}`;
    case "db2":
      return `jdbc:db2://${hp(s)}/${s.database}${cred.length || params.length ? ":" + [...cred, ...params].map(([k, v]) => `${k}=${v};`).join("") : ""}`;
    case "sqlite":
      return `jdbc:sqlite:${s.database}`;
    case "h2":
      return s.h2Mode === "mem" ? `jdbc:h2:mem:${s.database}${semi(params)}` : s.h2Mode === "file" ? `jdbc:h2:file:${s.database}${semi(params)}` : `jdbc:h2:tcp://${hp(s)}/${s.database}${semi(params)}`;
    case "snowflake":
      return `jdbc:snowflake://${s.host}/${q([...(s.database ? ([["db", s.database]] as Params) : []), ...cred, ...params])}`;
  }
}

function parseJdbc(url: string): Partial<State> {
  const u = url.trim();
  let m: RegExpExecArray | null;
  const qs = (str: string, sep = "&") =>
    str
      .split(sep)
      .filter(Boolean)
      .map((x) => {
        const i = x.indexOf("=");
        return [dec(x.slice(0, i < 0 ? x.length : i)), dec(i < 0 ? "" : x.slice(i + 1))] as [string, string];
      });
  const take = (p: [string, string][]) => {
    const user = p.find(([k]) => /^user(name)?$/i.test(k))?.[1] ?? "";
    const password = p.find(([k]) => /^password$/i.test(k))?.[1] ?? "";
    return { user, password, creds: !!(user || password), params: paramsToLines(p.filter(([k]) => !/^(user(name)?|password)$/i.test(k))) };
  };
  if ((m = /^jdbc:(mysql|mariadb|postgresql|redshift|clickhouse):\/\/([^/:?]+)(?::(\d+))?\/?([^?]*)(?:\?(.*))?$/i.exec(u)))
    return { db: m[1].toLowerCase() as Db, host: m[2], port: m[3] ?? DBS[m[1].toLowerCase() as Db].port, database: dec(m[4] ?? ""), ...take(qs(m[5] ?? "")) };
  if ((m = /^jdbc:oracle:thin:(?:([^/@]*)\/([^@]*))?@(.*)$/i.exec(u))) {
    const [rest, qstr] = m[3].split("?");
    const base = { db: "oracle" as Db, user: m[1] ?? "", password: m[2] ?? "", creds: !!m[1], params: paramsToLines(qs(qstr ?? "")) };
    let n: RegExpExecArray | null;
    if ((n = /^\/\/([^/:]+)(?::(\d+))?\/(.+)$/.exec(rest))) return { ...base, oracleMode: "service", host: n[1], port: n[2] ?? "1521", database: n[3] };
    if ((n = /^([^/:]+):(\d+):(.+)$/.exec(rest))) return { ...base, oracleMode: "sid", host: n[1], port: n[2], database: n[3] };
    return { ...base, oracleMode: "tns", database: rest };
  }
  if ((m = /^jdbc:sqlserver:\/\/([^;:\\]*)(?:\\[^;:]+)?(?::(\d+))?(.*)$/i.exec(u))) {
    const props = qs(m[3], ";");
    const db = props.find(([k]) => /^(databaseName|database)$/i.test(k))?.[1] ?? "";
    return { db: "sqlserver", host: m[1], port: m[2] ?? "1433", database: db, ...take(props.filter(([k]) => !/^(databaseName|database)$/i.test(k))) };
  }
  if ((m = /^jdbc:db2:\/\/([^/:]+)(?::(\d+))?\/([^:]*)(?::(.*))?$/i.exec(u))) return { db: "db2", host: m[1], port: m[2] ?? "50000", database: m[3], ...take(qs(m[4] ?? "", ";")) };
  if ((m = /^jdbc:sqlite:(.*)$/i.exec(u))) return { db: "sqlite", database: m[1] };
  if ((m = /^jdbc:h2:(mem|file|tcp):(.*)$/i.exec(u))) {
    const [main, ...props] = m[2].split(";");
    if (m[1] === "tcp") {
      const t = /^\/\/([^/:]+)(?::(\d+))?\/(.*)$/.exec(main);
      return { db: "h2", h2Mode: "tcp", host: t?.[1] ?? "", port: t?.[2] ?? "9092", database: t?.[3] ?? "", params: props.join("\n") };
    }
    return { db: "h2", h2Mode: m[1] as "mem" | "file", database: main, params: props.join("\n") };
  }
  if ((m = /^jdbc:snowflake:\/\/([^/?]+)\/?\??(.*)$/i.exec(u))) {
    const p = qs(m[2]);
    return { db: "snowflake", host: m[1], database: p.find(([k]) => k === "db")?.[1] ?? "", ...take(p.filter(([k]) => k !== "db")) };
  }
  throw new Error("unknown");
}

export default function JdbcUrlBuilder({ t, c }: ToolProps) {
  const [s, setS] = useState<State>({ db: "postgresql", host: "localhost", port: "5432", database: "appdb", user: "app", password: "", params: "sslmode=require", creds: false, oracleMode: "service", h2Mode: "mem" });
  const set = (p: Partial<State>) => setS((x) => ({ ...x, ...p }));
  const url = buildJdbc(s);
  const info = DBS[s.db];
  const noHost = s.db === "sqlite" || (s.db === "h2" && s.h2Mode !== "tcp") || (s.db === "oracle" && s.oracleMode === "tns");
  const dbLabel = s.db === "oracle" ? (s.oracleMode === "service" ? t.serviceName : s.oracleMode === "sid" ? "SID" : t.tnsAlias) : s.db === "sqlite" || (s.db === "h2" && s.h2Mode === "file") ? t.filePath : t.database;
  const spring = [`spring.datasource.url=${url}`, s.user && !s.creds ? `spring.datasource.username=${s.user}` : "", s.password && !s.creds ? `spring.datasource.password=${s.password}` : "", `spring.datasource.driver-class-name=${info.driver}`].filter(Boolean).join("\n");

  return (
    <div className="space-y-4">
      <ParseBox id="jdbc-parse" label={t.parseLabel} placeholder="jdbc:mysql://db.example.com:3306/shop?useSSL=true" errorText={t.parseError} onParse={(v) => setS((x) => ({ ...x, params: "", user: "", password: "", ...parseJdbc(v) }))} />
      <div className="panel grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Select label={t.dbType} value={s.db} onChange={(v) => set({ db: v as Db, port: DBS[v as Db].port })} options={(Object.keys(DBS) as Db[]).map((k) => ({ value: k, label: DBS[k].label }))} />
        {s.db === "oracle" && (
          <Select
            label={t.oracleMode}
            value={s.oracleMode}
            onChange={(v) => set({ oracleMode: v as State["oracleMode"] })}
            options={[
              { value: "service", label: t.serviceName },
              { value: "sid", label: "SID" },
              { value: "tns", label: t.tnsAlias },
            ]}
          />
        )}
        {s.db === "h2" && (
          <Select
            label={t.h2Mode}
            value={s.h2Mode}
            onChange={(v) => set({ h2Mode: v as State["h2Mode"] })}
            options={[
              { value: "mem", label: t.h2Mem },
              { value: "file", label: t.h2File },
              { value: "tcp", label: t.h2Tcp },
            ]}
          />
        )}
        {!noHost && <TextField id="jdbc-host" label={s.db === "snowflake" ? t.account : t.host} value={s.host} onChange={(v) => set({ host: v })} placeholder={s.db === "snowflake" ? "xy12345.eu-west-1.snowflakecomputing.com" : "localhost"} />}
        {!noHost && s.db !== "snowflake" && <TextField id="jdbc-port" label={t.port} value={s.port} onChange={(v) => set({ port: v.replace(/\D/g, "") })} />}
        <TextField id="jdbc-db" label={dbLabel} value={s.database} onChange={(v) => set({ database: v })} />
        {s.db !== "sqlite" && <TextField id="jdbc-user" label={t.user} value={s.user} onChange={(v) => set({ user: v })} />}
        {s.db !== "sqlite" && <SecretInput id="jdbc-pass" label={t.password} value={s.password} onChange={(v) => set({ password: v })} show={t.show} hide={t.hide} />}
        <div className="sm:col-span-2 lg:col-span-3">
          <Check label={t.credsInUrl} v={s.creds} set={(b) => set({ creds: b })} />
        </div>
        <div className="sm:col-span-2 lg:col-span-3">
          <ParamsField id="jdbc-params" label={t.params} value={s.params} onChange={(v) => set({ params: v })} hint={t.paramsHint} />
        </div>
      </div>
      <Outputs
        c={c}
        rows={[
          [t.url, url],
          [t.driver, info.driver],
          [t.spring, spring],
        ]}
      />
      {s.creds && s.password && <p className="text-xs text-semantic-warning">{t.passwordWarning}</p>}
    </div>
  );
}

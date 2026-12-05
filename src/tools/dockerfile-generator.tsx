"use client";
import { useMemo, useState } from "react";
import { Check, Segmented, fmt, type ToolProps } from "./kit";
import { CodeOut, GenLayout, Grid, KVRows, Pick, Section, Txt, type KV } from "./_devops/ui";

type Stack = "node" | "python" | "java" | "go" | "static";
type S = {
  stack: Stack;
  version: string;
  pm: string;
  build: boolean;
  buildCmd: string;
  outDir: string;
  start: string;
  port: string;
  workdir: string;
  nonRoot: boolean;
  health: boolean;
  healthPath: string;
  variant: string;
  spa: boolean;
  goPkg: string;
  artifact: string;
  env: KV[];
};

const VERSIONS: Record<Stack, string[]> = {
  node: ["24", "22", "20"],
  python: ["3.13", "3.14", "3.12", "3.11"],
  java: ["21", "25", "17"],
  go: ["1.25", "1.24"],
  static: ["24", "22"],
};
const PMS: Record<Stack, string[]> = {
  node: ["npm", "pnpm", "yarn"],
  python: ["pip", "uv", "poetry"],
  java: ["maven", "gradle"],
  go: ["go"],
  static: ["npm", "pnpm", "yarn"],
};
const VARIANTS: Record<Stack, string[]> = {
  node: ["alpine", "slim"],
  python: ["slim", "alpine"],
  java: ["alpine", "jammy"],
  go: ["distroless", "alpine", "scratch"],
  static: ["alpine"],
};

function defaults(stack: Stack): S {
  const base = { stack, version: VERSIONS[stack][0], pm: PMS[stack][0], variant: VARIANTS[stack][0], workdir: "/app", nonRoot: true, health: false, healthPath: "/health", spa: true, goPkg: ".", env: [] as KV[] };
  switch (stack) {
    case "node":
      return { ...base, build: true, buildCmd: "run build", outDir: "dist", start: "node dist/index.js", port: "3000", artifact: "" };
    case "python":
      return { ...base, build: false, buildCmd: "", outDir: "", start: "gunicorn --bind 0.0.0.0:8000 app:app", port: "8000", artifact: "" };
    case "java":
      return { ...base, build: true, buildCmd: "", outDir: "", start: "", port: "8080", artifact: "target/*.jar" };
    case "go":
      return { ...base, build: true, buildCmd: "", outDir: "", start: "", port: "8080", artifact: "" };
    case "static":
      return { ...base, build: true, buildCmd: "run build", outDir: "dist", start: "", port: "80", artifact: "" };
  }
}

function execForm(cmd: string) {
  const parts = cmd.match(/"[^"]*"|'[^']*'|\S+/g) ?? [];
  return "[" + parts.map((p) => JSON.stringify(p.replace(/^["']|["']$/g, ""))).join(", ") + "]";
}

function nodeInstall(pm: string, prod: boolean) {
  if (pm === "pnpm") return { files: "package.json pnpm-lock.yaml", pre: "RUN corepack enable\n", cmd: prod ? "pnpm install --frozen-lockfile --prod" : "pnpm install --frozen-lockfile" };
  if (pm === "yarn") return { files: "package.json yarn.lock .yarnrc.yml*", pre: "RUN corepack enable\n", cmd: "yarn install --immutable" };
  return { files: "package.json package-lock.json", pre: "", cmd: prod ? "npm ci --omit=dev && npm cache clean --force" : "npm ci" };
}

function runCmd(pm: string, script: string) {
  const s = script.trim().replace(/^run\s+/, "");
  return pm === "npm" ? `npm run ${s}` : `${pm} ${s}`;
}

function envLines(env: KV[]) {
  const e = env.filter((x) => x.k.trim());
  if (!e.length) return "";
  return "ENV " + e.map((x) => `${x.k.trim()}=${/[\s"'$]/.test(x.v) || !x.v ? JSON.stringify(x.v) : x.v}`).join(" \\\n    ") + "\n";
}

function healthLine(s: S, cmd: string) {
  return `HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \\\n  CMD ${cmd}\n`;
}

function generate(s: S): { file: string; ignore: string; notes: string[] } {
  const notes: string[] = [];
  const port = s.port.trim() || "8080";
  const wd = s.workdir.trim() || "/app";
  const url = `http://127.0.0.1:${port}${s.healthPath.startsWith("/") ? s.healthPath : "/" + s.healthPath}`;
  const head = "# syntax=docker/dockerfile:1\n";
  let f = head;
  let ignore = ".git\n.gitignore\n.dockerignore\nDockerfile*\ndocker-compose*.yml\ncompose*.yaml\n*.md\n.env\n.env.*\n.vscode\n.idea\n";

  if (s.stack === "node") {
    const img = `node:${s.version}-${s.variant}`;
    const dev = nodeInstall(s.pm, false);
    const prod = nodeInstall(s.pm, true);
    f += `\n# 1. Install all dependencies (cached while the lockfile is unchanged)\nFROM ${img} AS deps\nWORKDIR ${wd}\n${dev.pre}COPY ${dev.files} ./\nRUN --mount=type=cache,target=${s.pm === "pnpm" ? "/root/.local/share/pnpm/store" : s.pm === "yarn" ? "/root/.yarn/berry/cache" : "/root/.npm"} ${dev.cmd}\n`;
    if (s.build) f += `\n# 2. Build the app\nFROM ${img} AS build\nWORKDIR ${wd}\n${dev.pre}COPY --from=deps ${wd}/node_modules ./node_modules\nCOPY . .\nRUN ${runCmd(s.pm, s.buildCmd || "build")}\n`;
    const pruned = s.pm !== "yarn";
    if (pruned) f += `\n# ${s.build ? 3 : 2}. Production dependencies only\nFROM ${img} AS prod-deps\nWORKDIR ${wd}\n${prod.pre}COPY ${prod.files} ./\nRUN ${prod.cmd}\n`;
    else notes.push("yarn");
    f += `\n# Runtime image\nFROM ${img} AS runtime\nWORKDIR ${wd}\nENV NODE_ENV=production\n${envLines(s.env)}`;
    f += `COPY --from=${pruned ? "prod-deps" : "deps"} ${s.nonRoot ? "--chown=node:node " : ""}${wd}/node_modules ./node_modules\n`;
    if (s.build) f += `COPY --from=build ${s.nonRoot ? "--chown=node:node " : ""}${wd}/${s.outDir.replace(/^\.?\//, "") || "dist"} ./${s.outDir.replace(/^\.?\//, "") || "dist"}\nCOPY ${s.nonRoot ? "--chown=node:node " : ""}package.json ./\n`;
    else f += `COPY ${s.nonRoot ? "--chown=node:node " : ""}. .\n`;
    if (s.nonRoot) f += "USER node\n";
    f += `EXPOSE ${port}\n`;
    if (s.health) f += healthLine(s, `node -e "fetch('${url}').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"`);
    f += `CMD ${execForm(s.start || "node index.js")}\n`;
    ignore += "node_modules\nnpm-debug.log*\ncoverage\n" + (s.build ? `${s.outDir || "dist"}\n` : "") + ".next\n";
  } else if (s.stack === "python") {
    const img = s.variant === "alpine" ? `python:${s.version}-alpine` : `python:${s.version}-slim`;
    const user = s.variant === "alpine" ? "RUN addgroup -S app && adduser -S -G app app\n" : "RUN useradd --create-home --uid 10001 app\n";
    f += `\nFROM ${img} AS build\nENV PIP_NO_CACHE_DIR=1 \\\n    PIP_DISABLE_PIP_VERSION_CHECK=1\nWORKDIR ${wd}\n`;
    let venv = "/opt/venv";
    if (s.pm === "uv") {
      venv = `${wd}/.venv`;
      f += `COPY --from=ghcr.io/astral-sh/uv:latest /uv /uvx /bin/\nENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy\nCOPY pyproject.toml uv.lock ./\nRUN --mount=type=cache,target=/root/.cache/uv uv sync --frozen --no-dev --no-install-project\nCOPY . .\nRUN --mount=type=cache,target=/root/.cache/uv uv sync --frozen --no-dev\n`;
      notes.push("uvPin");
    } else if (s.pm === "poetry") {
      venv = `${wd}/.venv`;
      f += `ENV POETRY_VIRTUALENVS_IN_PROJECT=1 POETRY_NO_INTERACTION=1\nRUN pip install "poetry>=2,<3"\nCOPY pyproject.toml poetry.lock ./\nRUN poetry install --only main --no-root\nCOPY . .\n`;
    } else {
      f += `RUN python -m venv /opt/venv\nENV PATH="/opt/venv/bin:$PATH"\nCOPY requirements.txt .\nRUN pip install -r requirements.txt\n`;
    }
    f += `\nFROM ${img} AS runtime\nENV PYTHONDONTWRITEBYTECODE=1 \\\n    PYTHONUNBUFFERED=1 \\\n    PATH="${venv}/bin:$PATH"\n${envLines(s.env)}WORKDIR ${wd}\n`;
    if (s.nonRoot) f += user;
    if (s.pm === "pip") f += `COPY --from=build /opt/venv /opt/venv\nCOPY ${s.nonRoot ? "--chown=app:app " : ""}. .\n`;
    else f += `COPY --from=build ${s.nonRoot ? "--chown=app:app " : ""}${wd} ${wd}\n`;
    if (s.nonRoot) f += "USER app\n";
    f += `EXPOSE ${port}\n`;
    if (s.health) f += healthLine(s, `python -c "import urllib.request; urllib.request.urlopen('${url}', timeout=4)"`);
    f += `CMD ${execForm(s.start || "python main.py")}\n`;
    ignore += "__pycache__\n*.py[cod]\n.venv\nvenv\n.pytest_cache\n.mypy_cache\n.ruff_cache\n";
  } else if (s.stack === "java") {
    const gradle = s.pm === "gradle";
    const jre = s.variant === "alpine" ? `eclipse-temurin:${s.version}-jre-alpine` : `eclipse-temurin:${s.version}-jre-jammy`;
    if (gradle) f += `\nFROM gradle:jdk${s.version} AS build\nWORKDIR /src\nCOPY --chown=gradle:gradle . .\nRUN --mount=type=cache,target=/home/gradle/.gradle/caches gradle ${s.buildCmd.trim() || "bootJar"} --no-daemon\n`;
    else f += `\nFROM maven:3.9-eclipse-temurin-${s.version} AS build\nWORKDIR /src\nCOPY pom.xml .\nRUN --mount=type=cache,target=/root/.m2 mvn -B -q dependency:go-offline\nCOPY src ./src\nRUN --mount=type=cache,target=/root/.m2 mvn -B -q ${s.buildCmd.trim() || "package -DskipTests"}\n`;
    f += `\nFROM ${jre} AS runtime\nWORKDIR ${wd}\n${envLines(s.env)}`;
    if (s.nonRoot) f += s.variant === "alpine" ? "RUN addgroup -S app && adduser -S -G app app\n" : "RUN useradd --system --uid 10001 app\n";
    f += `COPY --from=build /src/${s.artifact.trim() || (gradle ? "build/libs/*.jar" : "target/*.jar")} app.jar\n`;
    if (s.nonRoot) f += "USER app\n";
    f += `EXPOSE ${port}\n`;
    if (s.health) f += healthLine(s, s.variant === "alpine" ? `wget -qO- ${url} || exit 1` : `curl -fsS ${url} || exit 1`);
    f += `ENTRYPOINT ${s.start.trim() ? execForm(s.start) : '["java", "-XX:MaxRAMPercentage=75", "-jar", "app.jar"]'}\n`;
    notes.push("jar");
    ignore += gradle ? "build\n.gradle\n" : "target\n";
  } else if (s.stack === "go") {
    const pkg = s.goPkg.trim() || ".";
    f += `\nFROM golang:${s.version}-alpine AS build\nWORKDIR /src\nCOPY go.mod go.sum ./\nRUN --mount=type=cache,target=/go/pkg/mod go mod download\nCOPY . .\nRUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \\\n    CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/app ${pkg}\n`;
    if (s.variant === "distroless") {
      f += `\nFROM gcr.io/distroless/static-debian12${s.nonRoot ? ":nonroot" : ""} AS runtime\n${envLines(s.env)}COPY --from=build /out/app /app\n${s.nonRoot ? "USER nonroot:nonroot\n" : ""}`;
      if (s.health) notes.push("noHealth");
    } else if (s.variant === "scratch") {
      f += `\nFROM scratch AS runtime\n${envLines(s.env)}COPY --from=build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/\nCOPY --from=build /out/app /app\n${s.nonRoot ? "USER 65534:65534\n" : ""}`;
      if (s.health) notes.push("noHealth");
    } else {
      f += `\nFROM alpine:3.22 AS runtime\nRUN apk add --no-cache ca-certificates tzdata${s.nonRoot ? " && adduser -D -u 10001 app" : ""}\n${envLines(s.env)}COPY --from=build /out/app /usr/local/bin/app\n${s.nonRoot ? "USER app\n" : ""}`;
    }
    f += `EXPOSE ${port}\n`;
    if (s.health && s.variant === "alpine") f += healthLine(s, `wget -qO- ${url} || exit 1`);
    f += `ENTRYPOINT ["${s.variant === "alpine" ? "/usr/local/bin/app" : "/app"}"]\n`;
    ignore += "bin\n*.test\ncoverage.out\n";
  } else {
    const img = s.nonRoot ? "nginxinc/nginx-unprivileged:1.28-alpine" : "nginx:1.28-alpine";
    const p = s.nonRoot ? "8080" : port;
    if (s.build) {
      const dev = nodeInstall(s.pm, false);
      f += `\nFROM node:${s.version}-alpine AS build\nWORKDIR /app\n${dev.pre}COPY ${dev.files} ./\nRUN ${dev.cmd}\nCOPY . .\nRUN ${runCmd(s.pm, s.buildCmd || "build")}\n`;
    }
    f += `\nFROM ${img} AS runtime\n`;
    if (s.spa || p !== "80") {
      f += `COPY <<"EOF" /etc/nginx/conf.d/default.conf\nserver {\n    listen ${p};\n    root /usr/share/nginx/html;\n    index index.html;\n    gzip on;\n    gzip_types text/css application/javascript application/json image/svg+xml;\n    location ~* \\.(?:js|css|woff2?|png|jpe?g|gif|svg|webp|avif|ico)$ {\n        expires 1y;\n        add_header Cache-Control "public, immutable";\n    }\n    location / {\n        try_files $uri $uri/ ${s.spa ? "/index.html" : "=404"};\n    }\n}\nEOF\n`;
    }
    f += s.build ? `COPY --from=build /app/${s.outDir.replace(/^\.?\//, "") || "dist"} /usr/share/nginx/html\n` : `COPY ${s.outDir.trim() ? s.outDir.replace(/^\.?\//, "") : "."} /usr/share/nginx/html\n`;
    f += `EXPOSE ${p}\n`;
    if (s.health) f += healthLine(s, `wget -qO- http://127.0.0.1:${p}/ || exit 1`);
    ignore += "node_modules\n";
    if (s.nonRoot) notes.push("unpriv");
  }
  return { file: f, ignore, notes };
}

export default function DockerfileGenerator({ t, c }: ToolProps) {
  const [s, setS] = useState<S>(() => defaults("node"));
  const up = (p: Partial<S>) => setS((x) => ({ ...x, ...p }));
  const out = useMemo(() => generate(s), [s]);
  const opts = (a: string[]) => a.map((v) => ({ value: v, label: v }));
  const st = s.stack;

  return (
    <GenLayout
      form={
        <>
          <Section title={t.stack}>
            <Segmented
              label={t.stack}
              value={st}
              onChange={(v) => setS(defaults(v))}
              options={[
                { value: "node", label: "Node.js" },
                { value: "python", label: "Python" },
                { value: "java", label: "Java" },
                { value: "go", label: "Go" },
                { value: "static", label: t.static },
              ]}
            />
            <Grid cols={3}>
              <Pick label={st === "static" ? t.nodeVersion : t.version} value={s.version} set={(v) => up({ version: v })} options={opts(VERSIONS[st])} />
              {st !== "go" && <Pick label={st === "java" ? t.buildTool : t.pm} value={s.pm} set={(v) => up({ pm: v, artifact: st === "java" ? (v === "gradle" ? "build/libs/*.jar" : "target/*.jar") : s.artifact })} options={opts(PMS[st])} />}
              {st !== "static" && <Pick label={t.variant} value={s.variant} set={(v) => up({ variant: v })} options={opts(VARIANTS[st])} />}
            </Grid>
          </Section>
          <Section title={t.buildRun}>
            {(st === "node" || st === "static") && <Check label={t.hasBuild} v={s.build} set={(b) => up({ build: b })} />}
            <Grid>
              {(st === "node" || st === "static") && s.build && <Txt label={t.buildScript} value={s.buildCmd} set={(v) => up({ buildCmd: v })} placeholder="build" hint={t.buildScriptHint} />}
              {(st === "node" || st === "static") && <Txt label={t.outDir} value={s.outDir} set={(v) => up({ outDir: v })} placeholder="dist" />}
              {st === "java" && <Txt label={t.buildArgs} value={s.buildCmd} set={(v) => up({ buildCmd: v })} placeholder={s.pm === "gradle" ? "bootJar" : "package -DskipTests"} />}
              {st === "java" && <Txt label={t.artifact} value={s.artifact} set={(v) => up({ artifact: v })} />}
              {st === "go" && <Txt label={t.goPkg} value={s.goPkg} set={(v) => up({ goPkg: v })} placeholder="./cmd/server" />}
              {st !== "static" && st !== "go" && <Txt label={t.start} value={s.start} set={(v) => up({ start: v })} placeholder={st === "java" ? "java -jar app.jar" : ""} className="sm:col-span-2" />}
              <Txt label={t.port} value={s.port} set={(v) => up({ port: v.replace(/\D/g, "") })} />
              <Txt label={t.workdir} value={s.workdir} set={(v) => up({ workdir: v })} />
            </Grid>
            {st === "static" && <Check label={t.spa} v={s.spa} set={(b) => up({ spa: b })} />}
          </Section>
          <Section title={t.hardening}>
            <div className="flex flex-wrap gap-x-5">
              <Check label={t.nonRoot} v={s.nonRoot} set={(b) => up({ nonRoot: b })} />
              <Check label={t.health} v={s.health} set={(b) => up({ health: b })} />
            </div>
            {s.health && st !== "static" && <Txt label={t.healthPath} value={s.healthPath} set={(v) => up({ healthPath: v })} />}
          </Section>
          <Section title={t.env}>
            <KVRows items={s.env} set={(env) => up({ env })} c={c} addLabel={t.addEnv} keyLabel={t.envName} valueLabel={t.envValue} keyPh="LOG_LEVEL" valuePh="info" />
            <p className="text-xs text-text-tertiary">{t.envHint}</p>
          </Section>
        </>
      }
      code={
        <>
          <CodeOut value={out.file} c={c} label="Dockerfile" filename="Dockerfile" rows={24} warnings={out.notes.map((n) => t[`note_${n}`])} />
          <CodeOut value={out.ignore} c={c} label=".dockerignore" filename=".dockerignore" rows={8} note={fmt(t.buildHint, { cmd: "docker build -t my-app ." })} />
        </>
      }
    />
  );
}

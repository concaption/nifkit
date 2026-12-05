"use client";
import { useMemo, useState } from "react";
import { Check, Segmented, type ToolProps } from "./kit";
import { ChipSet, CodeOut, GenLayout, Grid, Section, Txt, list } from "./_devops/ui";

type Stack = "node" | "python" | "go" | "java" | "rust" | "docker";
type S = {
  name: string;
  stack: Stack;
  push: boolean;
  branches: string;
  pr: boolean;
  tags: boolean;
  manual: boolean;
  cron: string;
  versions: string;
  os: string[];
  pm: string;
  lint: string;
  test: string;
  build: string;
  cache: boolean;
  concurrency: boolean;
  docker: boolean;
  image: string;
  timeout: string;
  artifact: string;
};

const DEF: Record<Stack, Partial<S>> = {
  node: { versions: "20, 22, 24", pm: "npm", lint: "run lint", test: "test", build: "run build", artifact: "dist" },
  python: { versions: "3.12, 3.13", pm: "pip", lint: "ruff check .", test: "pytest", build: "", artifact: "" },
  go: { versions: "1.24, 1.25", pm: "go", lint: "go vet ./...", test: "go test -race ./...", build: "go build ./...", artifact: "" },
  java: { versions: "21", pm: "maven", lint: "", test: "", build: "", artifact: "target/*.jar" },
  rust: { versions: "stable", pm: "cargo", lint: "cargo clippy --all-targets -- -D warnings", test: "cargo test --all-features", build: "cargo build --release", artifact: "" },
  docker: { versions: "", pm: "", lint: "", test: "", build: "", artifact: "" },
};

const START: S = { name: "CI", stack: "node", push: true, branches: "main", pr: true, tags: false, manual: true, cron: "", os: ["ubuntu-latest"], cache: true, concurrency: true, docker: false, image: "", timeout: "15", versions: "", pm: "", lint: "", test: "", build: "", artifact: "", ...DEF.node };

const q = (s: string) => (/^[\w./-]+$/.test(s) && !/^(true|false|yes|no|on|off|null|~|\d[\d.]*)$/i.test(s) ? s : JSON.stringify(s));

function nodeRun(pm: string, cmd: string) {
  const c = cmd.trim();
  if (!c) return "";
  if (pm === "npm") return c.startsWith("run ") || c === "test" ? `npm ${c}` : `npm run ${c}`;
  return `${pm} ${c.replace(/^run\s+/, "")}`;
}

function gen(s: S): { yaml: string; warn: string[] } {
  const warn: string[] = [];
  const vers = list(s.versions);
  const matrixV = vers.length > 1;
  const matrixOs = s.os.length > 1;
  const branches = list(s.branches);
  let y = `name: ${q(s.name || "CI")}\n\non:\n`;
  if (s.push || s.tags) {
    y += "  push:\n";
    if (s.push) y += `    branches: [${(branches.length ? branches : ["main"]).map(q).join(", ")}]\n`;
    if (s.tags) y += `    tags: ["v*"]\n`;
  }
  if (s.pr) y += `  pull_request:\n${branches.length ? `    branches: [${branches.map(q).join(", ")}]\n` : ""}`;
  if (s.cron.trim()) {
    y += `  schedule:\n    - cron: ${JSON.stringify(s.cron.trim())}\n`;
    if (s.cron.trim().split(/\s+/).length !== 5) warn.push("cron");
  }
  if (s.manual) y += "  workflow_dispatch:\n";
  if (!s.push && !s.pr && !s.tags && !s.manual && !s.cron.trim()) warn.push("noTrigger");
  y += `\npermissions:\n  contents: read\n${s.docker ? "  packages: write\n" : ""}`;
  if (s.concurrency) y += "\nconcurrency:\n  group: ${{ github.workflow }}-${{ github.ref }}\n  cancel-in-progress: true\n";
  y += "\njobs:\n";

  if (s.stack !== "docker") {
    const runsOn = matrixOs ? "${{ matrix.os }}" : s.os[0] || "ubuntu-latest";
    const ver = matrixV ? "${{ matrix.version }}" : vers[0] || "";
    y += `  build:\n    name: ${matrixV || matrixOs ? `Build (${[matrixOs ? "${{ matrix.os }}" : "", matrixV ? "${{ matrix.version }}" : ""].filter(Boolean).join(", ")})` : "Build"}\n    runs-on: ${runsOn}\n    timeout-minutes: ${parseInt(s.timeout) || 15}\n`;
    if (matrixV || matrixOs) {
      y += "    strategy:\n      fail-fast: false\n      matrix:\n";
      if (matrixOs) y += `        os: [${s.os.join(", ")}]\n`;
      if (matrixV) y += `        version: [${vers.map((v) => JSON.stringify(v)).join(", ")}]\n`;
    }
    y += "    steps:\n      - uses: actions/checkout@v5\n";
    const run = (name: string, cmd: string) => (cmd.trim() ? `      - name: ${name}\n        run: ${cmd.includes("\n") ? "|\n          " + cmd.split("\n").join("\n          ") : cmd}\n` : "");
    if (s.stack === "node") {
      if (s.pm === "pnpm") y += "      - uses: pnpm/action-setup@v4\n";
      y += `      - uses: actions/setup-node@v5\n        with:\n          node-version: ${JSON.stringify(ver || "lts/*")}\n${s.cache ? `          cache: ${s.pm}\n` : ""}`;
      if (s.pm === "pnpm") warn.push("pnpm");
      y += run("Install", s.pm === "npm" ? "npm ci" : s.pm === "pnpm" ? "pnpm install --frozen-lockfile" : "yarn install --immutable");
      y += run("Lint", nodeRun(s.pm, s.lint)) + run("Test", nodeRun(s.pm, s.test)) + run("Build", nodeRun(s.pm, s.build));
    } else if (s.stack === "python") {
      y += `      - uses: actions/setup-python@v6\n        with:\n          python-version: ${JSON.stringify(ver || "3.13")}\n${s.cache && s.pm === "pip" ? "          cache: pip\n" : ""}`;
      if (s.pm === "uv") y += `      - uses: astral-sh/setup-uv@v6\n${s.cache ? "        with:\n          enable-cache: true\n" : ""}` + run("Install", "uv sync --all-extras --dev");
      else if (s.pm === "poetry") y += run("Install", "pipx install poetry\npoetry install --no-interaction");
      else y += run("Install", "python -m pip install --upgrade pip\npip install -r requirements.txt");
      const pre = s.pm === "uv" ? "uv run " : s.pm === "poetry" ? "poetry run " : "";
      y += run("Lint", s.lint.trim() ? pre + s.lint.trim() : "") + run("Test", s.test.trim() ? pre + s.test.trim() : "") + run("Build", s.build.trim() ? pre + s.build.trim() : "");
    } else if (s.stack === "go") {
      y += `      - uses: actions/setup-go@v6\n        with:\n          go-version: ${JSON.stringify(ver || "stable")}\n${s.cache ? "" : "          cache: false\n"}`;
      y += run("Vet", s.lint) + run("Test", s.test) + run("Build", s.build);
    } else if (s.stack === "java") {
      const gradle = s.pm === "gradle";
      y += `      - uses: actions/setup-java@v5\n        with:\n          distribution: temurin\n          java-version: ${JSON.stringify(ver || "21")}\n${s.cache ? `          cache: ${gradle ? "gradle" : "maven"}\n` : ""}`;
      y += run("Lint", s.lint) + run("Test", s.test) + run("Build", s.build.trim() || (gradle ? "./gradlew build --no-daemon" : "mvn -B verify"));
    } else {
      y += `      - uses: dtolnay/rust-toolchain@master\n        with:\n          toolchain: ${ver || "stable"}\n          components: clippy, rustfmt\n${s.cache ? "      - uses: Swatinem/rust-cache@v2\n" : ""}`;
      y += run("Format", "cargo fmt --all -- --check") + run("Clippy", s.lint) + run("Test", s.test) + run("Build", s.build);
    }
    if (s.artifact.trim()) {
      y += `      - uses: actions/upload-artifact@v4\n${matrixV || matrixOs ? "        if: strategy.job-index == 0\n" : ""}        with:\n          name: build\n          path: ${s.artifact.trim()}\n          retention-days: 7\n`;
    }
  }

  if (s.docker || s.stack === "docker") {
    const img = s.image.trim() || "${{ github.repository }}";
    y += `${s.stack !== "docker" ? "\n" : ""}  docker:\n${s.stack !== "docker" ? "    needs: build\n" : ""}    runs-on: ubuntu-latest\n    timeout-minutes: 30\n    steps:\n      - uses: actions/checkout@v5\n      - uses: docker/setup-qemu-action@v3\n      - uses: docker/setup-buildx-action@v3\n      - uses: docker/login-action@v3\n        if: github.event_name != 'pull_request'\n        with:\n          registry: ghcr.io\n          username: \${{ github.actor }}\n          password: \${{ secrets.GITHUB_TOKEN }}\n      - id: meta\n        uses: docker/metadata-action@v5\n        with:\n          images: ghcr.io/${img}\n          tags: |\n            type=ref,event=branch\n            type=ref,event=pr\n            type=semver,pattern={{version}}\n            type=sha\n      - uses: docker/build-push-action@v6\n        with:\n          context: .\n          platforms: linux/amd64,linux/arm64\n          push: \${{ github.event_name != 'pull_request' }}\n          tags: \${{ steps.meta.outputs.tags }}\n          labels: \${{ steps.meta.outputs.labels }}\n${s.cache ? "          cache-from: type=gha\n          cache-to: type=gha,mode=max\n" : ""}`;
  }
  return { yaml: y, warn };
}

export default function GithubActionsGenerator({ t, c }: ToolProps) {
  const [s, setS] = useState<S>(START);
  const up = (p: Partial<S>) => setS((x) => ({ ...x, ...p }));
  const out = useMemo(() => gen(s), [s]);
  const st = s.stack;
  const pms: Record<Stack, string[]> = { node: ["npm", "pnpm", "yarn"], python: ["pip", "uv", "poetry"], go: [], java: ["maven", "gradle"], rust: [], docker: [] };
  return (
    <GenLayout
      form={
        <>
          <Section title={t.stack}>
            <Segmented
              label={t.stack}
              value={st}
              onChange={(v) => up({ stack: v, ...DEF[v], docker: v === "docker" ? false : s.docker })}
              options={[
                { value: "node", label: "Node.js" },
                { value: "python", label: "Python" },
                { value: "go", label: "Go" },
                { value: "java", label: "Java" },
                { value: "rust", label: "Rust" },
                { value: "docker", label: "Docker" },
              ]}
            />
            <Grid>
              <Txt label={t.name} value={s.name} set={(v) => up({ name: v })} mono={false} />
              {st !== "docker" && <Txt label={t.versions} value={s.versions} set={(v) => up({ versions: v })} hint={t.versionsHint} />}
            </Grid>
            {pms[st].length > 0 && <Segmented label={t.pm} showLabel value={s.pm} onChange={(v) => up({ pm: v })} options={pms[st].map((p) => ({ value: p, label: p }))} />}
            {st !== "docker" && <ChipSet label={t.os} all={["ubuntu-latest", "windows-latest", "macos-latest"]} value={s.os} set={(os) => up({ os: os.length ? os : ["ubuntu-latest"] })} mono />}
          </Section>
          <Section title={t.triggers}>
            <div className="flex flex-wrap gap-x-5">
              <Check label={t.onPush} v={s.push} set={(b) => up({ push: b })} />
              <Check label={t.onPr} v={s.pr} set={(b) => up({ pr: b })} />
              <Check label={t.onTags} v={s.tags} set={(b) => up({ tags: b })} />
              <Check label={t.onManual} v={s.manual} set={(b) => up({ manual: b })} />
            </div>
            <Grid>
              <Txt label={t.branches} value={s.branches} set={(v) => up({ branches: v })} hint={t.branchesHint} />
              <Txt label={t.cron} value={s.cron} set={(v) => up({ cron: v })} placeholder="0 6 * * 1" hint={t.cronHint} />
            </Grid>
          </Section>
          {st !== "docker" && (
            <Section title={t.steps}>
              <Grid>
                <Txt label={t.lint} value={s.lint} set={(v) => up({ lint: v })} />
                <Txt label={t.test} value={s.test} set={(v) => up({ test: v })} />
                <Txt label={t.build} value={s.build} set={(v) => up({ build: v })} placeholder={st === "java" ? (s.pm === "gradle" ? "./gradlew build" : "mvn -B verify") : ""} />
                <Txt label={t.artifact} value={s.artifact} set={(v) => up({ artifact: v })} hint={t.artifactHint} />
                <Txt label={t.timeout} value={s.timeout} set={(v) => up({ timeout: v.replace(/\D/g, "") })} />
              </Grid>
              <p className="text-xs text-text-tertiary">{st === "node" ? t.nodeHint : t.stepsHint}</p>
            </Section>
          )}
          <Section title={t.extras}>
            <div className="flex flex-wrap gap-x-5">
              <Check label={t.cache} v={s.cache} set={(b) => up({ cache: b })} />
              <Check label={t.concurrency} v={s.concurrency} set={(b) => up({ concurrency: b })} />
              {st !== "docker" && <Check label={t.docker} v={s.docker} set={(b) => up({ docker: b })} />}
            </div>
            {(s.docker || st === "docker") && <Txt label={t.image} value={s.image} set={(v) => up({ image: v })} placeholder="owner/app" hint={t.imageHint} />}
          </Section>
        </>
      }
      code={<CodeOut value={out.yaml} c={c} label=".github/workflows/ci.yml" filename="ci.yml" rows={26} warnings={out.warn.map((w) => t[`w_${w}`])} note={t.note} />}
    />
  );
}

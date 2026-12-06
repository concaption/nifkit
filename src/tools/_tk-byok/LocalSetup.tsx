"use client";
// Setup steps for local and custom OpenAI-compatible servers: the browser can only talk to them when the server
// allows this site's origin (CORS). Strings: the tool's t (local* keys).
import { Disclosure, type Common } from "../kit";
import { CodeCard } from "./Markdown";

const ORIGIN = "https://nifkit.com";

export function LocalSetup({ provider, t, c, compact }: { provider: string; t: Record<string, string>; c: Common; compact?: boolean }) {
  const body =
    provider === "ollama" ? (
      <ol className="list-decimal space-y-3 ps-5 text-sm text-text-secondary">
        <li>{t.localOllama1}</li>
        <li>
          {t.localOllama2}
          <CodeCard lang="macOS" code={`launchctl setenv OLLAMA_ORIGINS "${ORIGIN}"\n# then quit and reopen Ollama`} c={c} />
          <CodeCard lang="Linux (systemd)" code={`sudo systemctl edit ollama\n# add under [Service]:\nEnvironment="OLLAMA_ORIGINS=${ORIGIN}"\nsudo systemctl restart ollama`} c={c} />
          <CodeCard lang="Windows (PowerShell)" code={`setx OLLAMA_ORIGINS "${ORIGIN}"\n# then quit Ollama from the tray and start it again`} c={c} />
          <CodeCard lang="shell" code={`OLLAMA_ORIGINS=${ORIGIN} ollama serve`} c={c} />
        </li>
        <li>
          {t.localOllama3}
          <CodeCard lang="shell" code="ollama pull llama3.2" c={c} />
        </li>
        <li>{t.localBrowsers}</li>
      </ol>
    ) : provider === "lmstudio" ? (
      <ol className="list-decimal space-y-2 ps-5 text-sm text-text-secondary">
        <li>{t.localLm1}</li>
        <li>{t.localLm2}</li>
        <li>{t.localLm3}</li>
        <li>{t.localBrowsers}</li>
      </ol>
    ) : (
      <p className="text-sm text-text-secondary">{t.localCustom}</p>
    );
  return (
    <Disclosure summary={compact ? t.localTrouble : t.localSetup} defaultOpen={!compact} variant="card">
      {body}
    </Disclosure>
  );
}

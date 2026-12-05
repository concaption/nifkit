"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Check, CopyButton, DownloadButton, ErrorText, FileDrop, Segmented, baseName, type ToolProps } from "./kit";
import { CodeArea } from "./_utilities-3/ui";

const TEMPLATES: Record<string, string> = {
  flowchart: `flowchart TD
    A[Visitor lands on page] --> B{Signed up?}
    B -- Yes --> C[Send welcome email]
    B -- No --> D[Show offer]
    D --> E[Retarget in 3 days]
    C --> F((Done))
    E --> F`,
  sequence: `sequenceDiagram
    autonumber
    participant U as User
    participant A as API
    participant D as Database
    U->>A: POST /login
    A->>D: Find user by email
    D-->>A: User row
    alt Password ok
        A-->>U: 200 + token
    else Wrong password
        A-->>U: 401
    end`,
  class: `classDiagram
    class Order {
        +int id
        +Date placedAt
        +total() Decimal
    }
    class Customer {
        +String name
        +String email
    }
    class LineItem {
        +int quantity
        +Decimal price
    }
    Customer "1" --> "*" Order : places
    Order "1" *-- "1..*" LineItem`,
  state: `stateDiagram-v2
    [*] --> Draft
    Draft --> Review : submit
    Review --> Draft : request changes
    Review --> Published : approve
    Published --> Archived : archive
    Archived --> [*]`,
  er: `erDiagram
    CUSTOMER ||--o{ ORDER : places
    ORDER ||--|{ LINE_ITEM : contains
    PRODUCT ||--o{ LINE_ITEM : "ordered in"
    CUSTOMER {
        int id PK
        string email
    }
    ORDER {
        int id PK
        int customer_id FK
        date placed_at
    }`,
  gantt: `gantt
    title Website launch
    dateFormat YYYY-MM-DD
    section Design
    Wireframes      :a1, 2025-01-06, 5d
    Visual design   :a2, after a1, 7d
    section Build
    Frontend        :b1, after a2, 10d
    Backend         :b2, after a2, 12d
    section Launch
    QA              :c1, after b2, 4d
    Go live         :milestone, after c1, 0d`,
  pie: `pie showData
    title Traffic sources
    "Search" : 52
    "Direct" : 23
    "Social" : 15
    "Referral" : 10`,
  mindmap: `mindmap
  root((Product launch))
    Marketing
      Blog post
      Newsletter
    Sales
      Demo script
      Pricing page
    Support
      Docs
      FAQ`,
  timeline: `timeline
    title Company history
    2019 : Founded
    2020 : First customer
         : Seed round
    2022 : 100 customers
    2024 : Series A`,
  gitgraph: `gitGraph
    commit
    branch feature
    checkout feature
    commit
    commit
    checkout main
    merge feature
    commit`,
  journey: `journey
    title Checkout experience
    section Browse
      Find product: 4: Shopper
      Read reviews: 3: Shopper
    section Buy
      Add to cart: 5: Shopper
      Pay: 2: Shopper, Bank`,
  quadrant: `quadrantChart
    title Feature priority
    x-axis Low effort --> High effort
    y-axis Low impact --> High impact
    quadrant-1 Plan carefully
    quadrant-2 Do first
    quadrant-3 Skip
    quadrant-4 Quick wins later
    Dark mode: [0.3, 0.6]
    SSO: [0.8, 0.9]
    Export CSV: [0.2, 0.4]`,
};

type MermaidApi = typeof import("mermaid").default;
let loader: Promise<MermaidApi> | null = null;
const loadMermaid = () => (loader ??= import("mermaid").then((m) => m.default));

let renderSeq = 0;
// Canvas colours of the exported image: Mermaid's own dark theme background, or white.
const DIAGRAM_BG = { dark: "#333333", light: "#ffffff" };

function svgSize(svg: string) {
  const vb = /viewBox="[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+([\d.]+)"/.exec(svg);
  return vb ? { w: Number(vb[1]), h: Number(vb[2]) } : { w: 800, h: 600 };
}

async function svgToPng(svg: string, scale: number, background: string | null): Promise<Blob> {
  const { w, h } = svgSize(svg);
  const sized = svg.replace(/<svg\b([^>]*)>/, (m, attrs: string) => `<svg${attrs.replace(/\s(width|height)="[^"]*"/g, "").replace(/style="[^"]*"/, "")} width="${w}" height="${h}">`);
  const img = new Image();
  img.decoding = "async";
  const url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(sized);
  await new Promise<void>((res, rej) => {
    img.onload = () => res();
    img.onerror = () => rej(new Error("image"));
    img.src = url;
  });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(w * scale);
  canvas.height = Math.ceil(h * scale);
  const ctx = canvas.getContext("2d")!;
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.scale(scale, scale);
  ctx.drawImage(img, 0, 0, w, h);
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("png"))), "image/png"));
}

export default function MermaidEditor({ t, c }: ToolProps) {
  const [code, setCode] = useState(TEMPLATES.flowchart);
  const [template, setTemplate] = useState("flowchart");
  const [theme, setTheme] = useState<"default" | "neutral" | "dark" | "forest" | "base">("default");
  const [svg, setSvg] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [zoom, setZoom] = useState<"fit" | "100" | "150" | "200">("fit");
  const [transparent, setTransparent] = useState(false);
  const [png, setPng] = useState<Blob | null>(null);
  const [name, setName] = useState("diagram");
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    const handle = setTimeout(async () => {
      try {
        const mermaid = await loadMermaid();
        mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme, htmlLabels: false, flowchart: { htmlLabels: false }, fontFamily: "ui-sans-serif, system-ui, sans-serif" });
        if (!code.trim()) {
          if (alive) {
            setSvg("");
            setErr(null);
            setLoading(false);
          }
          return;
        }
        const id = `nk-mermaid-${++renderSeq}`;
        try {
          const out = await mermaid.render(id, code);
          if (alive) {
            setSvg(out.svg);
            setErr(null);
          }
        } finally {
          // Mermaid leaves a temporary node (and an error graphic on failure) in the body.
          document.getElementById(id)?.remove();
          document.getElementById("d" + id)?.remove();
        }
      } catch (e) {
        if (alive) setErr(String((e as Error)?.message ?? e).split("\n").slice(0, 6).join("\n"));
      } finally {
        if (alive) setLoading(false);
      }
    }, 300);
    return () => {
      alive = false;
      clearTimeout(handle);
    };
  }, [code, theme]);

  // Keep a PNG ready for the download button.
  useEffect(() => {
    if (!svg) return setPng(null);
    let alive = true;
    svgToPng(svg, 2, transparent ? null : theme === "dark" ? DIAGRAM_BG.dark : DIAGRAM_BG.light)
      .then((b) => alive && setPng(b))
      .catch(() => alive && setPng(null));
    return () => {
      alive = false;
    };
  }, [svg, transparent, theme]);

  const onFiles = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    let text = await f.text();
    const block = /```mermaid\s*\n([\s\S]*?)```/.exec(text);
    if (block) text = block[1];
    setCode(text.trim());
    setName(baseName(f.name));
  };

  const { w } = svg ? svgSize(svg) : { w: 0 };
  const width = zoom === "fit" ? "100%" : `${(w * Number(zoom)) / 100}px`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-56">
          <Select
            label={t.template}
            value={template}
            onChange={(v) => {
              setTemplate(v);
              setCode(TEMPLATES[v]);
            }}
            options={Object.keys(TEMPLATES).map((k) => ({ value: k, label: t[`tpl_${k}`] }))}
          />
        </div>
        <div className="w-full sm:w-44">
          <Select label={t.theme} value={theme} onChange={(v) => setTheme(v as typeof theme)} options={["default", "neutral", "dark", "forest", "base"].map((k) => ({ value: k, label: t[`th_${k}`] }))} />
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <CodeArea
            id="mermaid-code"
            label={t.code}
            value={code}
            onChange={setCode}
            rows={18}
            placeholder="flowchart LR&#10;  A --> B"
            actions={
              <>
                <CopyButton c={c} text={code} />
                <Button size="sm" variant="ghost" onClick={() => setCode("")}>
                  {c.clear}
                </Button>
              </>
            }
          />
          <FileDrop c={c} compact accept=".mmd,.mermaid,.md,.txt" onFiles={onFiles} hint={t.dropHint} />
        </div>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium text-text-primary">{t.preview}</span>
            <Segmented
              label={t.zoom}
              value={zoom}
              onChange={setZoom}
              options={[
                { value: "fit", label: t.fit },
                { value: "100", label: "100%" },
                { value: "150", label: "150%" },
                { value: "200", label: "200%" },
              ]}
            />
          </div>
          <div ref={box} className="min-h-64 overflow-auto rounded-xl border border-border p-4"
            style={{ background: theme === "dark" ? DIAGRAM_BG.dark : DIAGRAM_BG.light }} aria-live="polite">
            {loading && !svg && <p className="text-sm text-text-tertiary">{t.loading}</p>}
            {svg && (
              // Mermaid output is sanitized (securityLevel "strict").
              <div className="mx-auto [&_svg]:h-auto [&_svg]:!max-w-none [&_svg]:w-full" style={{ width }} dangerouslySetInnerHTML={{ __html: svg }} />
            )}
          </div>
          <ErrorText msg={err} />
          {err && svg && <p className="text-xs text-text-tertiary">{t.staleNote}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <DownloadButton c={c} data={svg || null} filename={`${name}.svg`} type="image/svg+xml" label={t.downloadSvg} />
            <DownloadButton c={c} data={png} filename={`${name}.png`} type="image/png" label={t.downloadPng} />
            <CopyButton c={c} text={"```mermaid\n" + code.trim() + "\n```"} />
            <span className="text-xs text-text-tertiary">{t.copyMd}</span>
          </div>
          <Check label={t.transparent} v={transparent} set={setTransparent} />
        </div>
      </div>
    </div>
  );
}

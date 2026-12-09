// "For this page": which Nifkit tools fit what the user is looking at, and what to hand them.
// input: "url" = the page address as text, "file" = the page itself as a file (a PDF, an image, a JSON file),
// "text" = the page's text body (JSON / CSV / Markdown viewed raw), null = just open the tool.
// Every slug is checked against the bundled index before it is shown, so a renamed tool simply drops out.

const YT = /^https:\/\/(www\.|m\.)?youtube\.com\/(watch|shorts\/|live\/)|^https:\/\/youtu\.be\//;

export const CONTEXT_LABELS = {
  youtube: "YouTube video",
  pdf: "PDF",
  image: "Image",
  json: "JSON",
  code: "Code & data files",
  social: "Social sites",
  page: "Any page",
};

/** page: { url, contentType?, title? } */
export function pageContext(page, s) {
  const on = (k) => s?.contexts?.[k] !== false;
  const url = page.url || "";
  let u;
  try { u = new URL(url); } catch { return null; }
  if (!/^(https?|file):$/.test(u.protocol)) return null;
  if (u.hostname === "nifkit.com" || u.hostname.endsWith(".nifkit.com")) return null;
  const ct = (page.contentType || "").toLowerCase();
  const path = u.pathname.toLowerCase();
  const ext = (path.match(/\.([a-z0-9]{1,6})$/) || [])[1] || "";
  const T = (slug, input = null) => ({ slug, input });

  if (on("youtube") && YT.test(url))
    return {
      kind: "youtube", label: "YouTube video", short: "Video tools",
      tools: [T("youtube-thumbnail-grabber", "url"), T("youtube-timestamp-link", "url"), T("youtube-embed-code", "url"),
        T("qr-code-generator", "url"), T("youtube-thumbnail-image"), T("subtitle-editor"), T("video-thumbnails")],
    };
  if (on("pdf") && (ct === "application/pdf" || ext === "pdf"))
    return {
      kind: "pdf", label: "PDF", short: "Edit this PDF",
      tools: ["pdf-editor", "pdf-compress", "pdf-to-word", "pdf-sign", "pdf-to-text", "pdf-to-jpg", "merge-pdf", "split-pdf",
        "ocr-pdf", "pdf-redact", "pdf-annotate", "pdf-to-markdown", "rotate-pdf", "pdf-unlock", "pdf-protect"].map((x) => T(x, "file")),
    };
  if (on("image") && (ct.startsWith("image/") || /^(png|jpe?g|webp|gif|avif|bmp|svg|ico|heic|tiff?)$/.test(ext)))
    return {
      kind: "image", label: "Image", short: "Edit this image",
      tools: ["image-compressor", "image-resizer", "image-converter", "image-crop", "image-to-text", "image-palette",
        "image-metadata", "image-upscaler", "image-redact", "image-to-base64", "add-text-to-image"].map((x) => T(x, "file")),
    };
  if (on("json") && (ct.includes("json") || ext === "json"))
    return {
      kind: "json", label: "JSON", short: "Format this JSON",
      tools: ["json-formatter", "json-viewer", "json-to-csv", "json-to-typescript", "json-schema", "json-path", "json-to-excel", "json-to-yaml"].map((x) => T(x, "text")),
    };
  if (on("code")) {
    if (ct.includes("csv") || ext === "csv" || ext === "tsv")
      return { kind: "csv", label: "CSV", short: "Open this CSV", tools: ["csv-studio", "csv-to-json", "csv-chart", "csv-cleaner", "csv-analyzer", "csv-to-sql"].map((x) => T(x, "text")) };
    if (ct.includes("markdown") || ext === "md" || ext === "markdown")
      return { kind: "markdown", label: "Markdown", short: "Preview Markdown", tools: ["markdown-preview", "markdown-to-pdf", "markdown-to-html", "markdown-toc", "word-counter"].map((x) => T(x, "text")) };
    if (/^(ya?ml)$/.test(ext)) return { kind: "yaml", label: "YAML", short: "Format YAML", tools: ["yaml-formatter", "yaml-to-json"].map((x) => T(x, "text")) };
    if (ext === "xml" || ct.includes("xml")) return { kind: "xml", label: "XML", short: "Format XML", tools: ["xml-formatter", "xml-to-json", "xml-validator"].map((x) => T(x, "text")) };
    if (u.hostname === "github.com" && /^\/[^/]+\/[^/]+/.test(u.pathname))
      return { kind: "github", label: "GitHub", short: "GitHub tools", tools: [T("github-url-parser", "url"), T("readme-generator"), T("github-actions-validator"), T("code-to-image"), T("qr-code-generator", "url")] };
  }
  if (on("social")) {
    const h = u.hostname.replace(/^www\./, "");
    if (h === "x.com" || h === "twitter.com")
      return { kind: "social", label: "X (Twitter)", short: "Post tools", tools: [T("x-post-image"), T("thread-splitter"), T("x-header-image"), T("character-counter"), T("fancy-text-generator")] };
    if (h === "linkedin.com")
      return { kind: "social", label: "LinkedIn", short: "Post tools", tools: [T("linkedin-post-image"), T("linkedin-banner-image"), T("character-counter"), T("fancy-text-generator"), T("social-image-resizer")] };
    if (h === "instagram.com")
      return { kind: "social", label: "Instagram", short: "Post tools", tools: [T("instagram-post-image"), T("instagram-story-image"), T("instagram-bio-generator"), T("social-image-resizer"), T("fancy-text-generator")] };
  }
  if (on("page") && /^https?:$/.test(u.protocol)) {
    const tracked = [...u.searchParams.keys()].some((k) => /^(utm_|fbclid|gclid|mc_|igshid|si$)/.test(k));
    return {
      kind: "page", label: "This page", short: null, quiet: true,
      tools: [T("qr-code-generator", "url"), ...(tracked ? [T("url-cleaner", "url")] : []), T("link-preview-checker", "url"), T("url-parser", "url"), T("color-eyedropper"), T("screenshot-annotator")],
    };
  }
  return null;
}

/** Drop slugs the bundled index does not know. */
export function resolveContext(ctx, index) {
  if (!ctx) return null;
  const tools = ctx.tools.map((t) => ({ ...t, tool: index.bySlug.get(t.slug) })).filter((t) => t.tool);
  return tools.length ? { ...ctx, tools } : null;
}

// ---- pasted / selected text (same idea as the site's paste-anything, short lists) ----
export function textKinds(raw) {
  const s = raw.trim();
  const one = !s.includes("\n");
  if (one && /^https?:\/\/\S+$/i.test(s)) return ["url-cleaner", "qr-code-generator", "url-parser", "url-decoder", "link-preview-checker"];
  if (one && /^eyJ[\w-]*\.eyJ[\w-]*\.[\w-]*$/.test(s)) return ["jwt-decoder", "jwt-inspect"];
  if (/^[[{]/.test(s)) { try { JSON.parse(s); return ["json-formatter", "json-viewer", "json-to-csv", "json-to-typescript"]; } catch {} }
  if (one && /^(#[0-9a-f]{3,8}|(rgb|hsl|oklch)a?\([^)]*\))$/i.test(s)) return ["color-converter", "contrast-checker", "palette-generator"];
  if (one && /^\d{10}(\d{3})?$/.test(s)) return ["timestamp-converter", "unix-timestamp"];
  if (one && s.length >= 16 && s.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(s)) return ["base64-decode", "base64"];
  if (/^\s*(select|insert|update|delete|create|with)\s/i.test(s)) return ["sql-formatter", "sql-minifier"];
  if (/^curl\s/i.test(s)) return ["curl-converter"];
  if (one && /^-?\d[\d,]*(\.\d+)?$/.test(s)) return ["number-to-words", "amount-in-words", "number-base-converter"];
  return ["word-counter", "case-converter", "text-summarizer", "ai-translator", "qr-code-generator", "text-cleaner", "readability-checker"];
}

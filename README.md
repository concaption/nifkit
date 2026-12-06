<p align="center">
  <a href="https://nifkit.com"><img src="public/icons/icon-192.png" width="88" height="88" alt="Nifkit"></a>
</p>

<h1 align="center">Nifkit</h1>

<p align="center">
  <b>1,500+ free browser tools that never upload your files.</b><br>
  PDF, images, data, code, text, media, business, engineering and more, in 19 languages.<br>
  Every tool is open source. Read exactly what runs in your browser.
</p>

<p align="center">
  <a href="https://nifkit.com"><b>nifkit.com</b></a> ·
  <a href="#all-tools-are-open-source">Why open source</a> ·
  <a href="#run-it-yourself">Run it yourself</a> ·
  <a href="#add-a-tool">Add a tool</a> ·
  <a href="CONTRIBUTING.md">Contribute</a>
</p>

<p align="center">
  <a href="LICENSE"><img alt="MIT licence" src="https://img.shields.io/badge/licence-MIT-2ea44f"></a>
  <img alt="1,537 tools" src="https://img.shields.io/badge/tools-1%2C537-f97316">
  <img alt="19 languages" src="https://img.shields.io/badge/languages-19-0ea5e9">
  <img alt="No uploads" src="https://img.shields.io/badge/uploads-none-6b7280">
  <img alt="Works offline" src="https://img.shields.io/badge/works-offline-6b7280">
</p>

---

## What it is

Nifkit is a site of small, fast tools for everyday jobs: merge a PDF, compress a photo, format JSON, convert a unit, make an invoice, check a regex, trim a video, find prayer times. Most tool sites upload your file to their server, make you sign up, cap your usage or fill the page with ads. Nifkit does the work on your own device instead.

- **Private by design.** Files and text are processed in your browser with JavaScript, WebAssembly and on-device AI. They never leave your device. A handful of tools that need the internet (a DNS lookup, a link preview) say so clearly on the page.
- **Free, no limits, no account.** No sign-up, no daily caps, no watermarks.
- **Works offline.** Install it as an app, or turn on offline mode in Settings, and every tool keeps working without a connection.
- **19 languages**, including right-to-left Arabic, Urdu and Saraiki.
- **Fast.** A static site. Each tool is its own small bundle, loaded only when you open it.

## All tools are open source

Every one of the 1,537 tools is in this repository under the MIT licence. Each tool page on nifkit.com has an **Open source** badge that opens that tool's own source file here, so you can check what it does with your data before you use it.

- One tool is one file: `src/tools/<slug>.tsx` (for example [`src/tools/merge-pdf.tsx`](src/tools/merge-pdf.tsx) for nifkit.com/en/merge-pdf/).
- Shared helpers for a family of tools live next to them in `src/tools/_<pack>/`.
- Fork it, self-host it, learn from it, or send a fix.

## The tools

| Category | Tools | Examples |
|---|---:|---|
| PDF | 83 | merge, split, compress, edit, sign, redact, PDF to Word, OCR |
| Images | 117 | compress, resize, convert, crop, remove background, image to text |
| Data | 97 | JSON, CSV, YAML, XML, SQL: format, convert, validate, query |
| Developer | 283 | encoders, generators, regex, JWT, cron, diff, Python and other compilers |
| Text | 81 | word count, case convert, diff, grammar check, summarize, translate |
| Security | 50 | passwords, hashes, encryption, file encryption, 2FA codes |
| Utilities | 250 | calculators, converters, QR codes, timers, finance and health |
| Design | 68 | colours, contrast, gradients, CSS generators, fonts |
| Business | 101 | invoices, receipts, quotes, letters, payslips |
| Editors | 28 | full editors for documents, spreadsheets, slides, vector art, code, LaTeX, audio and video |
| Files | 36 | inspect, compare, zip and convert any file |
| Audio & Video | 68 | trim, convert, compress, extract audio, make GIFs |
| Social Media | 42 | captions, hashtags, image sizes, post previews |
| Engineering | 123 | circuit, structural, fluid and control calculators, simulators, reference tables |
| Faith & calendars | 110 | prayer times, Quran reader and recitation, religious calendars and festival dates |

The full, searchable list is at [nifkit.com](https://nifkit.com).

## How it works

- **Next.js 15 static export**, React 19, Tailwind CSS 4. No server: the build is plain HTML, CSS and JS that any static host or CDN can serve.
- **Heavy lifting in the browser**: pdf-lib and PDF.js for PDFs, ffmpeg.wasm for audio and video, Pyodide for Python, pandoc and LaTeX compiled to WebAssembly, Tesseract for OCR, Chrome's built-in AI and Transformers.js for on-device AI. Large engines are downloaded only when a tool needs them, with the size shown first.
- **A service worker** caches pages and tool code, so visited tools work offline; offline mode downloads everything.
- **Translations**: English strings are the source; every other language falls back to English for any missing key.

## Run it yourself

Requirements: Node.js 20+ and pnpm.

```bash
pnpm install
pnpm dev        # http://localhost:3000
pnpm build      # static site in out/
pnpm start      # serve out/
pnpm lint       # type-check
```

The `out/` folder is the whole site. Upload it to any static host (Nginx, Caddy, Cloudflare Pages, Netlify, GitHub Pages, an S3 bucket).

## Project layout

```
src/
  app/[locale]/              pages: home, /c/<category>/, /<tool>/, start page, settings
  components/ui/             the shared design system (buttons, fields, selects, dialogs...)
  components/icons/          the icon set
  lib/registry/<pack>.ts     tool lists, one file per pack, in display order
  lib/i18n.ts                languages and text direction
  messages/<locale>.json     site strings
  messages/tools/<pack>/     tool strings per pack and language (en.json is the source)
  tools/<slug>.tsx           one component per tool
  tools/_<pack>/             helpers shared inside a pack
  tools/kit.tsx              the tool kit: panels, file drop, copy and download, results, tables
  tools/ToolLoader.tsx       generated: one lazy chunk per tool
public/sw.js                 service worker (offline)
scripts/                     loader generator, i18n checks, translation, OG images
```

## Add a tool

1. Add the slug to a pack in `src/lib/registry/<pack>.ts`.
2. Create `src/tools/<slug>.tsx` with a default export taking `{ t, c }` (`ToolProps` from `kit.tsx`). Build the UI from `src/components/ui/` and `src/tools/kit.tsx` so it matches the rest of the site.
3. Add `"<slug>": { "name", "desc", "t": { ... } }` to `src/messages/tools/<pack>/en.json`.
4. Run `node scripts/gen-loader.mjs` (it also runs before `dev` and `build`) and `pnpm lint`.

The rules every tool follows are in [CONTRIBUTING.md](CONTRIBUTING.md): no uploads, logical CSS for right-to-left languages, shared components only.

## Contributing

Bug reports, tool ideas, translations and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). Found a security or privacy problem? See [SECURITY.md](SECURITY.md).

## Licence

[MIT](LICENSE). Some tools load third-party engines at run time (for example ffmpeg.wasm, Pyodide, SwiftLaTeX); those keep their own licences, noted in the tool's code.

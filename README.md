# Nifkit

Free, fast, private browser tools: 1,000+ PDF, image, text, data, developer, design, media and business tools in 18 languages. Live at **[nifkit.com](https://nifkit.com)**.

Almost every tool runs entirely in your browser. Files and text are never uploaded. The few tools that must reach the network (DNS lookups, an HTTP client, currency rates) are labelled "Uses the web".

## Stack

- Next.js 15 (static export), React 19, Tailwind CSS v4, TypeScript
- WebAssembly where it helps (ffmpeg.wasm, sql.js, formatters), Web Workers for heavy work
- No backend for the tools; the site is plain static files

## Run it

```bash
pnpm install
pnpm dev          # http://localhost:3000
pnpm build        # static site in out/
npx tsc --noEmit  # type check
```

Optional: copy `.env.example` to `.env.local`. Without it the site builds with no analytics.

## Layout

| Path | What |
|---|---|
| `src/app/[locale]/` | Pages: home, tool pages, categories, tags, settings, start page |
| `src/tools/<slug>.tsx` | One component per tool; `src/tools/_<pack>/` holds a pack's shared helpers |
| `src/lib/registry/<pack>.ts` | Which tools exist (order = popularity within the pack) |
| `src/messages/` | UI strings: `<locale>.json` for the site, `tools/<pack>/<locale>.json` per tool pack |
| `src/components/ui/` | The design system (buttons, fields, selects, date pickers...) |
| `scripts/` | Build helpers: tool loader, offline manifest, OG images, translations |
| `extension/new-tab/` | Optional browser extension that opens Nifkit in new tabs |
| `server/feedback/` | Tiny optional feedback endpoint (posts to Slack) |

## Adding a tool

1. Add the slug to a pack in `src/lib/registry/`.
2. Create `src/tools/<slug>.tsx` (use components from `src/components/ui/`, logical CSS like `ms-`/`me-` because Arabic and Urdu are right-to-left).
3. Add its name, description and strings to `src/messages/tools/<pack>/en.json`.
4. `node scripts/gen-loader.mjs` and `npx tsc --noEmit`.

Translations for other languages fall back to English until added.

## Privacy

No accounts, no uploads. Settings, favourites, bookmarks and history stay in your browser's storage.

## License

[MIT](LICENSE)

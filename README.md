# Toolkit

Free browser tools: PDF, images, text, data, developer, security, utilities and design. Built with Next.js 15 (App Router) and React 19. The site is a static export, so it needs no server and can be hosted on any CDN.

Every tool runs in the visitor's browser. Files are never uploaded.

## Memory

Product memory (features, design system, decisions, backlog, changelog) is in [`memory/`](memory/README.md). Open work: [`memory/BACKLOG.md`](memory/BACKLOG.md).

## Commands

```bash
pnpm install
pnpm dev        # http://localhost:3000
pnpm build      # static site in out/
pnpm start      # serve out/
pnpm lint       # type-check
```

## Layout

```
src/
  app/
    (root)/page.tsx                  /        picks the visitor's language, redirects to /<locale>/
    [locale]/page.tsx                /en/     home with search and category filter
    [locale]/c/[category]/page.tsx   /en/c/pdf/
    [locale]/[tool]/page.tsx         /en/merge-pdf/
    sitemap.ts, robots.ts
  lib/
    site.ts       product name and domain (rename here)
    i18n.ts       locale list and text direction (18 languages; RTL for ar, ur)
    tools.ts      tool registry: slug + category, in display order
    messages.ts   loads src/messages/<locale>.json, falls back to English per key
    seo.ts        title, description, canonical and hreflang alternates
  messages/       en.json is the source; other locales mirror its keys
  tools/          one React component per tool, plus shared kit.tsx
    ToolLoader.tsx  next/dynamic map, so each tool is its own JS chunk
```

## Adding a tool

1. Add `{ slug, category }` to `src/lib/tools.ts`.
2. Create `src/tools/<slug>.tsx` with a default export taking `{ t, c }` (`ToolProps` from `kit.tsx`).
   - `t`: the tool's own strings from `messages/<locale>.json` → `tools.<slug>.t`
   - `c`: the shared strings from `common`
3. Add the dynamic import line to `src/tools/ToolLoader.tsx`.
4. Add `tools.<slug>` (`name`, `desc`, `t`) to `en.json`, then to the other locales.

## Adding a language

Add it to `LOCALES` in `src/lib/i18n.ts` (set `dir: "rtl"` for right-to-left scripts). Then add `src/messages/<code>.json`. Any key missing from that file shows the English text.

## Before launch

- Set `SITE.name` and `SITE.url` in `src/lib/site.ts`. The sitemap, canonical URLs and hreflang tags all use them.

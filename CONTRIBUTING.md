# Contributing to Nifkit

Thanks for helping. Nifkit is a set of free tools that run entirely in the browser, and every contribution has to keep it that way.

## Ways to help

- **Report a bug**: open an issue with the tool's URL, what you did, what you expected and what happened. Browser and device help a lot.
- **Suggest a tool**: open an issue describing the task, who needs it, and the sites people use for it today.
- **Fix a translation**: tool strings are in `src/messages/tools/<pack>/<locale>.json`, site strings in `src/messages/<locale>.json`. Many languages were machine-translated first, so corrections from native speakers are very welcome.
- **Send a pull request**: small, focused changes are easiest to review.

## Ground rules for tools

1. **No uploads.** A tool processes files and text on the user's device. If a tool truly needs the network (a DNS lookup, fetching a public URL), it must say so on the page and send only what the task needs. Never send file contents or typed text anywhere.
2. **Heavy engines load on demand.** Big libraries (WebAssembly engines, AI models) are loaded only when the tool needs them, from a pinned version, with the download size shown before it starts.
3. **Use the shared parts.** Build the UI from `src/components/ui/` and `src/tools/kit.tsx` (panels, `FileDrop`, `CopyButton`, `download()`, `DataTable`, `ResultHero`, `ErrorText`...). Icons come from `@/components/icons`. No hand-styled native selects, checkboxes or ranges.
4. **Right-to-left ready.** Use logical CSS only: `ms-`/`me-`, `ps-`/`pe-`, `start-`/`end-`, `text-start`. Arabic, Urdu and Saraiki pages run right to left. Code, file names and numbers that must stay left to right get `dir="ltr"`.
5. **Strings, not text in code.** Every visible string goes in the pack's `en.json`; other languages fall back to English until translated.
6. **Light and dark, phone and desktop.** Check the tool at 390 px wide and on desktop, in both themes, with no sideways scrolling.
7. **Copy and download.** Every useful output can be copied or downloaded.

## Adding a tool

1. Add the slug to a pack in `src/lib/registry/<pack>.ts` (in display order).
2. Create `src/tools/<slug>.tsx` with a default export taking `{ t, c }` (`ToolProps` from `kit.tsx`).
3. Add its `name`, `desc` and `t` strings to `src/messages/tools/<pack>/en.json`.
4. Run `node scripts/gen-loader.mjs` (it checks that every tool has a component and English strings).
5. Run `pnpm lint` (TypeScript) and try the tool with `pnpm dev`.

## Pull requests

- Describe what changed and how you tested it (browsers, phone, RTL, dark mode).
- Keep unrelated formatting changes out of the diff.
- By contributing you agree your work is released under the MIT licence.

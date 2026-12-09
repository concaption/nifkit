# Nifkit browser extension

Install: https://chromewebstore.google.com/detail/cgdaakaaipddolemjenblmaddglbnchd (Chrome, Edge, Brave).
The folder is still called `new-tab/` because v1 was only a new tab page; it is the whole extension now.

## What it does (v2)

- **New tab**: every new tab opens Nifkit (`newtab.js` redirects to `https://nifkit.com/?src=newtab`; the site picks
  the page from Settings > Start). A redirect, not an iframe, so storage is not partitioned.
- **Toolbar popup** (`popup/`, Alt+Shift+K): search all tools offline from the bundled `lib/tools.json`, category
  chips, favourites (star), recent tools, and "For this page" suggestions for the current tab. Works without site
  access: clicking the icon grants `activeTab`.
- **Floating button + search panel** (`content/content.js`, Alt+Shift+N): a draggable button at the page edge with a
  count of suggestions, a one-time hint pill ("Edit this PDF"), and a search panel. All inside a closed shadow root.
- **Buttons on content**: point at a large image for image tools, or at a YouTube player for video tools.
- **Right-click menus**: selected text, images, links, PDF links, the page.
- **Settings page** (`options/`): site access, floating button (side, height, tuck), image/video buttons, hidden
  sites, suggestions (hint, toolbar label, per context), open in tab/this tab/window, tool language, theme,
  menus, shortcuts, privacy, reset.

## Suggestions

`lib/context.js` maps the page (address + `document.contentType`) to tools: YouTube, PDF, image, JSON, CSV,
Markdown, YAML, XML, GitHub, X / LinkedIn / Instagram, any page. Each suggestion says what it hands over:
`url` (page address as text), `file` (the PDF or image itself), `text` (the page body) or nothing.

## Hand-over to a tool

The service worker keeps the input under a one-time token and opens
`https://nifkit.com/<locale>/<slug>/#nk=<token>&nkx=<extension id>`. The tool page (`src/lib/handoff.ts`,
`HandoffReceiver`) asks for it with `chrome.runtime.sendMessage` (allowed by `externally_connectable`, nifkit.com
only) and fills the tool's file input or text box. Files travel in 4 MB base64 parts; tokens expire after 5
minutes and are deleted once read. If the service worker cannot fetch a file (bot protection, cookies) it retries
from inside the tab. If that fails too, the tool opens empty and the user is told to download and drop the file.

## Permissions

`storage`, `contextMenus`, `activeTab`, `scripting`: no install warning, so the v1 -> v2 update does not disable the
extension. `<all_urls>` is an **optional** host permission, asked for from the popup or the settings page; when
granted, the in-page script is registered with `chrome.scripting.registerContentScripts` (never on nifkit.com).
Files opened from disk need "Allow access to file URLs" in the extension details.

## Load it unpacked

`chrome://extensions` > Developer mode > Load unpacked > this folder. A dev install has a different ID; the
hand-over still works because the ID travels in the URL (`nkx`).

## Zip it

```bash
node scripts/pack-extension.mjs   # runs scripts/gen-extension-index.mjs first (out/en/search.json, else the live site)
```

Writes `public/downloads/nifkit-new-tab.zip` (served at `/downloads/nifkit-new-tab.zip`). Bump `version` in
`manifest.json` first.

## Publish an update

Chrome Web Store Developer Dashboard > the Nifkit item > Package > upload the zip. Update the listing for v2:
name "Nifkit: 1,600+ free tools on every page", screenshots of the popup, the panel on a PDF and the settings
page. Privacy: single purpose "Quick access to Nifkit's browser tools from any page"; host permission (optional)
justification: show the Nifkit button and page-specific suggestions, and read the PDF/image/text the user chooses to
open in a tool; no data collected, no remote code.

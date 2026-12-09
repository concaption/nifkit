# Nifkit New Tab (Chrome extension)

Install: https://chromewebstore.google.com/detail/cgdaakaaipddolemjenblmaddglbnchd (works in Chrome, Edge and Brave).

A tiny Manifest V3 extension that makes every new tab open Nifkit. It has **no permissions**: `newtab.html` just
redirects to `https://nifkit.com/?src=newtab`, and the site's root page sends you to whatever you chose in
**Settings > Start > New tab** (default: the Start page). Your bookmarks and settings live in nifkit.com's own
storage, so they are the same whether you open Nifkit from a new tab or by hand.

It is a redirect, not an iframe: an iframe would get partitioned storage and show different data.
It is not part of the Next.js build.

## Load it unpacked (for yourself or for testing)

1. Open `chrome://extensions` (Edge: `edge://extensions`, Brave: `brave://extensions`).
2. Turn on **Developer mode**.
3. Click **Load unpacked** and choose this `extension/new-tab/` folder (or the unzipped download).
4. Open a new tab. Chrome asks once whether to keep the changed new tab page: choose **Keep it**.

## Zip it

```bash
node scripts/pack-extension.mjs
```

This writes `public/downloads/nifkit-new-tab.zip`, which the site serves at `/downloads/nifkit-new-tab.zip`
(Settings > Start > Download extension). Re-run it after changing anything in this folder, and bump `version` in
`manifest.json` first.

## Publish to the Chrome Web Store

1. Sign in to the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole) with your
   own developer account (one-time registration fee).
2. **New item**, upload `public/downloads/nifkit-new-tab.zip`.
3. Store listing: name "Nifkit New Tab", a 128px icon (`icons/icon-128.png`), at least one 1280x800 screenshot of the
   Start page, category "Productivity".
4. Privacy: single purpose "Replaces the new tab page with nifkit.com". No permissions, no data collected, no remote code.
5. Submit for review. Published 2026-12-07; the store URL is `SITE.chromeExtension` in `src/lib/site.ts`, linked from
   Settings > Start ("Add to Chrome") and the site footer. For an update, bump `version`, re-pack and upload the zip
   in the dashboard.

## Known behaviour

- Because the page redirects, the address bar shows the nifkit.com address and the cursor is not in the address bar.
  This is how every redirecting new-tab extension behaves; Nifkit's own search box is on the Start page.
- Offline, the new tab shows Nifkit's cached pages once you have visited them.

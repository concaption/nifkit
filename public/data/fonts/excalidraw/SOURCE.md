# Whiteboard fonts

Self-hosted copies of the canvas fonts shipped in `@excalidraw/excalidraw` 0.18.1 (npm, MIT package),
`dist/prod/fonts/`, unmodified, so the whiteboard tool never fetches them from a CDN.
The whiteboard sets `window.EXCALIDRAW_ASSET_PATH` to `/data/fonts/excalidraw/`.

| Folder | Font | Licence |
|---|---|---|
| Excalifont | Excalifont | SIL OFL 1.1 |
| Virgil | Virgil | SIL OFL 1.1 |
| Nunito | Nunito | SIL OFL 1.1 |
| Lilita | Lilita One | SIL OFL 1.1 |
| ComicShanns | Comic Shanns | MIT |
| Cascadia | Cascadia Code | SIL OFL 1.1 |
| Liberation | Liberation Sans | SIL OFL 1.1 |
| Assistant | Assistant | SIL OFL 1.1 |

Not copied: Xiaolai (the 13 MB CJK hand-drawn font, 209 unicode-range slices). The tool lists the version-pinned
jsDelivr copy as the second asset path, so a slice is fetched only when CJK text is drawn, and the service worker
caches it like any other pinned package.

To refresh after an upgrade: copy the folders above from `node_modules/@excalidraw/excalidraw/dist/prod/fonts/`.

# CAD Phase 1 lanes

Plan: `nifkit-pm/memory/plans/2026-12-09-web-cad-plan.md` (sections 2.x, Phase 1, Decisions). Phase 0 report:
`nifkit-pm/memory/discovery/2026-12-09-cad-phase0-spike.md`. Licences: replicad (MIT, bundled in the kernel
worker only), OpenCascade via replicad-opencascadejs 1.2.1 (LGPL-2.1-only) and planegcs 1.3.0 (LGPL-2.0+) are
fetched at runtime as separate unmodified files, never bundled, never npm dependencies. No IGES in Phase 1.

## Packs and slugs

| Pack | Category | Slugs | Notes |
|---|---|---|---|
| `kit-cad` | editors (full-window workspace) | `online-cad` | The app. Strings in `src/messages/tools/kit-cad/en.json`. |
| `kit-cad-landings` | design (normal tool page with SEO text) | `step-viewer`, `step-to-stl` | Plan 2.12: landings are normal pages, separate pack. |

`2d-cad`, `dxf-*` and other landings arrive in phase 3.

## Ownership (no lane edits another lane's files)

| Lane | Owns |
|---|---|
| A kernel | `_cad/kernel/**` (worker, engine loader, regen executor, naming, tessellation, measure, STEP/STL IO in the worker) |
| B solver/sketch | `_cad/solver/**`, `_cad/commands/tools/sketch-*`, `_cad/render/sketch-overlay.ts`, `_cad/core/sketch/**` (profile region detection) |
| C render | `_cad/render/**` except `sketch-overlay.ts` (CadViewport, picking, view cube, sections, display modes) |
| D core/shell | `_cad/core/**` except `core/sketch/**`, `_cad/store/**`, `_cad/ui/**`, `_cad/commands/registry.ts`, `_cad/commands/features/**`, `src/tools/online-cad.tsx`, `src/messages/tools/kit-cad/*` |
| E IO/landings | `src/tools/step-viewer.tsx`, `src/tools/step-to-stl.tsx`, `src/messages/tools/kit-cad-landings/*`, `_cad/io/**` (.nifcad zip, export UI), `_cad/samples/**`, the `step` format registration in `_kit-3d/formats.ts` (coordinate: one small additive edit only) |
| Lead | `package.json`/lockfile, `src/lib/registry/*`, `tools.ts`, `tool-icons/*`, `device-data.json`, `public/sw.js`, offline manifest, notices, gen-loader output, contracts below |

## Contracts (day 1; changes need a LANES.md note and a ping to all lanes)

| File | What | Implemented by |
|---|---|---|
| `core/doc/schema.ts` | `.nifcad` v1: `NifCad`, `Param`, `PartStudio`, `Feature` union, sketch entities/constraints, `TopoRef` (+ `aliases`), `GeomSig`, `BodyRef`, `ProfileRef`, `RefResolution`, `emptyDoc`, `topoRoot` | D (ids, expr, migrate, history) |
| `kernel/protocol.ts` | Worker messages: `regen` (with `generation`), `tessellate`, `describe`, `resolve`, `measure`, `export`, `import`, `reset`; `BodyMesh`, `FeatureStatus`, `RegenRequest/Result` | A |
| `kernel/client.ts` | `KernelClient`: `load`, `regen` (null when stale), `tessellate`, `describe`, `resolve`, `measure`, `export`, `import`, `reset`, `stop` (terminate + respawn), `dispose` | A (worker side) |
| `solver/adapter.ts` | `SketchSolver`: `ready`, `solve`, `solveDrag`, `dispose`; `SolveResult` with `redundant` vs `conflicting`; `NullSolver` stub | B |
| `render/viewport.ts` | `Viewport` interface, `Hit`, `Highlight`, `DisplayMode`, `PlaneFrame`, events | C |
| `commands/registry.ts` | `Command`, `Tool`, `CommandCtx`, `Txn`/`Patch`, `registerCommand` | D owns; A-E register |

## Rules

- **Strings.** Only lane D edits `src/tools/online-cad.tsx` and `kit-cad/en.json`; only lane E edits `kit-cad-landings/en.json`. Other lanes put the strings they need in `src/tools/_cad/strings-<lane>.json` (flat `{ "key": "English text" }`), and lane D merges them.
- **Spike findings baked into the contracts:**
  - Face normals: replicad's `normalAt` ignores orientation, so take `GeomSig.n` from the oriented face.
  - Fused faces get a primary name plus `aliases`. Split pieces get `#k` by centroid order. The resolver falls back on `topoRoot`.
  - planegcs "conflicting but solved" means `redundant`. Warm the solver up when its worker starts.
  - Mesh is the slow step (0.4-0.5 s for 200 faces): use a `coarse` mesh while editing and `fine` when idle or exporting.
  - The download progress denominator is `OCCT_WASM_BYTES` (decompressed). The user sees `OCCT_TRANSFER_BYTES`.
- **Never bundle OpenCascade or planegcs.** The release check greps `out/_next/static` for `opencascade`/emscripten markers.
- **Canvas is LTR.** UI uses logical (RTL-safe) classes and kit components; icons from `@/components/icons`.
- **Tests.** Node tests go in `scripts/test/cad-<lane>-*.test.mjs`. Run `pnpm exec tsc --noEmit` (NODE_OPTIONS=--max-old-space-size=8192) before handing back.
- **Git.** Do not commit, push or deploy unless the lead asks. Do not touch other lanes' files; if a contract must change, say so in your report.

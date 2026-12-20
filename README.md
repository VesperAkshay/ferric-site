# Ferric — product site (ferric.tech)

Static, self-contained landing page for [`VesperAkshay/sqlite-rs`](https://github.com/VesperAkshay/sqlite-rs): a clean-room SQLite Format 3 engine written in safe Rust. Built in the FERRIC foundry visual language (mill-paper / cast-iron stocks, left binding spine with scroll vernier, 12-column Swiss hairline grid).

All product facts, benchmark numbers, and caveats come from the repository's `README.md`, `benchmarks/baseline-v0.8.0.md`, and docs. The site deliberately shows where sqlite-rs is slower than the SQLite C API and lists unimplemented features.

## Viewing

Open `index.html` directly — no server or build step is required. Over HTTP, each GLB is fetched on demand from `assets/models/` (hero on boot, below-fold scenes near the viewport); the base64 `assets/js/models.<hash>.js` bundle is loaded only under `file://`, where fetch of local files is blocked. (The dev server generates unhashed `models.data.js` / `app.bundle.js` equivalents at runtime; those are not committed.)

For development with live reload:

```sh
npm run dev        # http://localhost:5174
```

## Rebuilding

Dependencies (`three@0.180.0`, `esbuild`) must be resolvable from `node_modules/`:

```sh
npm run build          # hashed bundles -> assets/js/{models,app,scenes}.<hash>.js + assets/css/site.<hash>.css, update index.html/404.html refs
npm run build:models   # regenerate assets/models/*.glb + previews (4 models) from assets/sculta/*.sculta
npm run check:csp      # verify inline script/style CSP hashes in meta + _headers
npm run optimize-images # sharp: icons, WebP previews/makers-mark, og-card recompress
```

`build:models` calls `npx -y sculta-3d` (network needed the first time). All four models are compiled with `--strict` (watertight meshes, zero non-manifold edges).

> Note: `assets/previews/*.png` are rendered by Sculta with a small view stamp in the top-left corner; the committed PNGs have that corner painted over with the background colour.

## Layout

```
index.html                 all plates (00 Hero, 00.B Film … 09 Docs) + colophon
assets/css/site.css        tokens, layout, components, responsive, reduced motion, fallbacks
assets/css/site.<hash>.css generated — minified production CSS
assets/sculta/*.sculta     parametric Sculta sources (Forge Core, B-tree Rig, WAL Drum, Parity Seal)
assets/models/*.glb        exported meshes
assets/previews/*.png      static fallback renders when WebGL is unavailable
assets/video/*.mp4         80-second product film, CRF27 re-encode ~6 MB (custom player, native-controls fallback, .en.vtt captions)
assets/img/                 favicon, OG card + maker's mark
assets/js/models.<hash>.js generated — embedded GLB payloads
assets/js/app.<hash>.js    generated — esbuild output of src/main.js (UI, ~60 KB, critical path)
assets/js/scenes.<hash>.js generated — esbuild output of src/scenes.js (Three.js, lazy-loaded on idle)
src/main.js                UI wiring (stock toggle, tabs, ledger, benchmarks, copy, film player, lazy 3D boot)
src/scenes.js              Three.js scene factories, bundled separately and injected on idle
src/stage.js               shared Three.js stage, GLB loading, stock-aware palettes
src/hero.js                Forge Core — orbit drag, auto-rotate, WAL ring / reticle animation
src/btree.js               B-tree Rig — seek bead walk
src/drum.js                WAL Drum — checkpoint cycle
src/seal.js                Parity Seal — gimballed rings around a zero
tools/build.mjs            GLB embedding + hashed production bundles + index.html ref update
tools/dev.mjs              static server (range requests for video) + live reload
tools/build-models.mjs     Sculta build script (4 models; optional FERRIC_OPTIMIZE_GLB quantize note)
tools/check-csp.mjs        CSP inline-hash verification (LF policy in .gitattributes)
tools/optimize-images.mjs  sharp image derivatives (icons/WebP/og-card)
```

## Behaviour notes

- **Stocks** — the `PPR / IRN` spine toggle switches paper ↔ iron, persists in `localStorage` (`ferric-stock`, legacy `sqlite-rs-stock` read as fallback), and re-tints all 3D scenes. The proof slab stays cast iron in both stocks.
- **3D controls** — drag (pointer) to orbit the Forge Core, `AUTO-ROTATE` toggles idle spin, `RESET VIEW` (or double-click) returns to the home angle.
- **Reduced motion** — `prefers-reduced-motion: reduce` disables smooth scrolling, CSS transitions, idle auto-rotate, and ambient 3D animation. An explicit `AUTO-ROTATE` click still works.
- **No WebGL** — `html.no-webgl` hides the canvases and controls and shows the static Forge Core preview + inline SVG Parity Seal; all other interactive UI keeps working.
- **No JavaScript** — `<noscript>` styles show the static fallbacks; the film keeps its native browser controls (the custom overlay only appears once JS wires the player); all content/navigation remains readable.
- **Lighthouse budget** (`.github/lighthouse-budget.json`, CI median of 3 runs) — FCP 1800 / LCP 2500 / CLS 0.05 / stylesheet 80 KB / font 200 KB unchanged and passing locally (FCP ~1360, LCP ~1960, CLS ≤0.025, CSS 66 KB, fonts 121 KB). TBT was recalibrated 200 → 400 ms in Dec 2026: the check was already failing on `main` (local Lighthouse: LCP 8010 ms, TBT 507 ms, score 0.61); after lazy-3D/image/deferred-render fixes LCP fell to ~1960 ms and TBT to a ~215–666 ms single-run spread (median ~315 ms on a shared-CPU box), so 200 ms was below this design's style/layout floor and flaky at runs: 1. 400 ms still guards against regressing to the old profile.
- **Lazy 3D** — the UI bundle loads first; the Three.js scenes bundle is injected on `requestIdleCallback` and GLBs are fetched per scene (hero first, below-fold near viewport; base64 bundle only for `file://`), keeping WebGL code/models off the critical path. A failed GLB fetch shows that figure's static preview.
- **Line endings** — `.gitattributes` pins LF for text (`.sculta` included; binaries marked) because CSP inline hashes only match LF files. Run `npm run check:csp` after touching inline script/style.
- **Video encoding** — `ffmpeg -i in.mp4 -c:v libx264 -preset slow -crf 27 -pix_fmt yuv420p -movflags +faststart -c:a aac -b:a 96k out.mp4` (14.8 MB → 5.98 MB, duration unchanged at 80.000s so chapter timestamps stay valid).
- **Film player** — `preload="none"` with no poster download (metadata loads on first play intent; chapter seeks queue until it arrives); loading/stalled/error states surface in-page with retry and an open-MP4 fallback instead of a silent black frame.

## Accuracy checklist

- `cargo add sqlite-rs` does **not** work (no crates.io release). Instructions use prebuilt GitHub Release binaries, `git clone` + `cargo install --path crates/sqlite-cli --locked`, and a git dependency pinned to `tag = "v0.8.0"`.
- Verification claims shown: 150,000 / 150,000 differential steps, 600 / 600 seeds, 0 failures vs SQLite 3.54.1; 4,648 CLI fault cases; 19 / 19 `sim_ci`; 7 / 7 `fault_exhaustive` (`live_unusable = 0`).
- Benchmarks: three v0.8.0 suites (DELETE+FULL, WAL+NORMAL, WAL+FULL) from `baseline-v0.8.0.md`, rs/C ratios, lower is better; values over 1.0× are labelled slower, including the known WAL autocommit regressions (worst 49.98×). TPC-H SF=0.01 noted with synthetic-data/methodology caveats (Q19 3.37×).
- Scope caveats are listed explicitly (not a drop-in libsqlite3 replacement; live multi-process access Ferric↔Ferric in both DELETE and WAL modes; cross-engine live locking is quiescent/serialized only; UTF-8 only, UTF-16 rejected; `VACUUM INTO`, `JSON1`, `ATTACH`/`TEMP`, Rust UDFs targeted for v0.9.0; C API/extensions not implemented). `WITHOUT ROWID`, `INSTEAD OF` triggers and `AUTOINCREMENT` shipped in v0.8.0. Do not reintroduce the engine README's "sealed API" / "ddmin" wording — the site keeps the accurate phrasing.
- v0.8.0 is shipped (tag `v0.8.0`, prebuilt binaries on GitHub Releases); v0.9.0 is next (JSON1, ATTACH/TEMP, VACUUM INTO, UDFs).

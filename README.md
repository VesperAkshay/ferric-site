# Ferric — product site (ferric.tech)

Static, self-contained landing page for [`VesperAkshay/sqlite-rs`](https://github.com/VesperAkshay/sqlite-rs): a clean-room SQLite Format 3 engine written in safe Rust. Built in the FERRIC foundry visual language (mill-paper / cast-iron stocks, left binding spine with scroll vernier, 12-column Swiss hairline grid).

All product facts, benchmark numbers, and caveats come from the repository's `README.md`, `benchmarks/baseline-v0.7.0.md`, and docs. The site deliberately shows where sqlite-rs is slower than the SQLite C API and lists unimplemented features.

## Viewing

Open `index.html` directly — no server or build step is required. GLB models are base64-embedded in the hashed `assets/js/models.<hash>.js` bundle so WebGL works from `file://`. (The dev server generates unhashed `models.data.js` / `app.bundle.js` equivalents at runtime; those are not committed.)

For development with live reload:

```sh
npm run dev        # http://localhost:5174
```

## Rebuilding

Dependencies (`three@0.180.0`, `esbuild`) must be resolvable from `node_modules/`:

```sh
npm run build        # re-embed GLBs + minified bundles -> assets/js/{models,app}.<hash>.js + assets/css/site.<hash>.css, and update index.html refs
npm run build:models # regenerate assets/models/*.glb + previews from assets/sculta/*.sculta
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
assets/video/*.mp4         80-second product film (custom player, native-controls fallback)
assets/img/                 favicon, OG card + maker's mark
assets/js/models.<hash>.js generated — embedded GLB payloads
assets/js/app.<hash>.js    generated — esbuild output of src/main.js
src/main.js                UI wiring (stock toggle, tabs, ledger, benchmarks, copy, film player, 3D boot)
src/stage.js               shared Three.js stage, GLB loading, stock-aware palettes
src/hero.js                Forge Core — orbit drag, auto-rotate, WAL ring / reticle animation
src/btree.js               B-tree Rig — seek bead walk
src/drum.js                WAL Drum — checkpoint cycle
src/seal.js                Parity Seal — gimballed rings around a zero
tools/build.mjs            GLB embedding + hashed production bundles + index.html ref update
tools/dev.mjs              static server (range requests for video) + live reload
tools/build-models.mjs     Sculta build script
```

## Behaviour notes

- **Stocks** — the `PPR / IRN` spine toggle switches paper ↔ iron, persists in `localStorage` (`ferric-stock`, legacy `sqlite-rs-stock` read as fallback), and re-tints all 3D scenes. The proof slab stays cast iron in both stocks.
- **3D controls** — drag (pointer) to orbit the Forge Core, `AUTO-ROTATE` toggles idle spin, `RESET VIEW` (or double-click) returns to the home angle.
- **Reduced motion** — `prefers-reduced-motion: reduce` disables smooth scrolling, CSS transitions, idle auto-rotate, and ambient 3D animation. An explicit `AUTO-ROTATE` click still works.
- **No WebGL** — `html.no-webgl` hides the canvases and controls and shows the static Forge Core preview + inline SVG Parity Seal; all other interactive UI keeps working.
- **No JavaScript** — `<noscript>` styles show the static fallbacks; the film keeps its native browser controls (the custom overlay only appears once JS wires the player); all content/navigation remains readable.
- **Film player** — preloads metadata only; chapter seeks queue until metadata loads; loading/stalled/error states surface in-page with retry and an open-MP4 fallback instead of a silent black frame.

## Accuracy checklist

- `cargo add sqlite-rs` does **not** work (no crates.io release). Instructions use `git clone` + `cargo install --path crates/sqlite-cli --locked`, and a git dependency pinned to `tag = "v0.7.0"`.
- Verification claims shown: 120,000 / 120,000 differential steps, 12 / 12 runs, 480 / 480 seeds, 0 failures vs SQLite 3.54.1; 3,204 CLI fault cases; 16 / 16 `sim_ci`; 6 / 6 `fault_exhaustive` (`live_unusable = 0`).
- Benchmarks: three suites (DELETE+FULL, WAL+NORMAL, WAL+FULL), rs/C ratios, lower is better; values over 1.0× are labelled slower.
- Scope caveats are listed explicitly (not a drop-in libsqlite3 replacement; live multi-process access is WAL-only — DELETE-mode concurrent writers are a known gap, serialise writers or use WAL; cross-engine live locking limits; `WITHOUT ROWID`, `INSTEAD OF` view triggers, `VACUUM INTO`, `AUTOINCREMENT` semantics, C API/extensions not implemented). The linked compatibility matrix in the engine repo may lag the site's scope summary; the site copy is the current statement.
- v0.7.0 is shipped; v0.8.0 is in development (workspace version `0.8.0-dev`).

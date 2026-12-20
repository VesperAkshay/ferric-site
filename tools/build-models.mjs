// Rebuild every Sculta model from assets/sculta/*.sculta.
// Each model is compiled with --strict (watertight, no non-manifold edges) and
// exported to assets/models/<name>.glb plus an isometric preview PNG.
//
//   npm run build:models
//
// Requires network access the first time so `npx -y sculta-3d` can fetch the CLI.
import { spawnSync } from 'node:child_process';
// Optional GLB shrink (no WASM decoders — CSP): FERRIC_OPTIMIZE_GLB=1 runs
// `npx -y @gltf-transform/cli optimize --compress quantize` style passes
// (dedup/prune/weld/quantize; KHR_mesh_quantization is native in Three.js).
// Compare against assets/previews/*.png after; drop if anything differs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Windows' shell joins arguments without quoting, so every path must be quoted
// explicitly (the workspace path contains a space: "...\New folder\...").
const q = (s) => `"${String(s).replace(/"/g, '\\"')}"`;

export const MODELS = ['forge_core', 'parity_seal', 'btree_rig', 'wal_drum'];

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(path.join(ROOT, 'assets/models'), { recursive: true });
  fs.mkdirSync(path.join(ROOT, 'assets/previews'), { recursive: true });
  let failed = 0;
  for (const name of MODELS) {
    const src = path.join(ROOT, 'assets/sculta', `${name}.sculta`);
    const glb = path.join(ROOT, 'assets/models', `${name}.glb`);
    const png = path.join(ROOT, 'assets/previews', `${name}.png`);
    console.log(`\n=== ${name} ===`);
    const cmd = [
      'npx', '-y', 'sculta-3d', 'eval', '--strict', '--scene',
      '--out', q(glb), '--render', q(png), '--view', 'iso', '--size', '900', q(src),
    ].join(' ');
    const res = spawnSync(cmd, { stdio: 'inherit', shell: true, cwd: ROOT });
    if (res.status !== 0) failed++;
  }
  if (failed) {
    console.error(`\n${failed} model(s) failed strict validation.`);
    process.exit(1);
  }
  console.log('\nAll models exported with WT=ok NM=0. Run `npm run build` to embed them.');
}

// Embed the Sculta GLBs and bundle the Three.js application.
//
//   npm install        (once: three@0.180.0 + esbuild)
//   npm run build      -> assets/js/models.data.js + assets/js/app.bundle.js
//
// models.data.js contains the GLBs as base64 so the site also works when
// index.html is opened straight from disk (file://), where fetch() of local
// binaries is blocked by the browser.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { MODELS } from './build-models.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const data = {};
let total = 0;
for (const name of MODELS) {
  const buf = fs.readFileSync(path.join(ROOT, 'assets/models', `${name}.glb`));
  total += buf.length;
  data[name] = buf.toString('base64');
}
const js = '/* Embedded 3D models (base64) for offline/static operation */\n'
  + `window.FERRIC_MODELS = ${JSON.stringify(data)};\n`;
fs.writeFileSync(path.join(ROOT, 'assets/js/models.data.js'), js);
console.log(`embedded ${MODELS.length} models, ${total} bytes glb -> ${js.length} bytes js`);

await build({
  entryPoints: [path.join(ROOT, 'src/main.js')],
  bundle: true,
  format: 'iife',
  target: 'es2020',
  outfile: path.join(ROOT, 'assets/js/app.bundle.js'),
  minify: true,
  legalComments: 'none',
  logLevel: 'info',
});
const out = fs.statSync(path.join(ROOT, 'assets/js/app.bundle.js'));
console.log(`bundle ${out.size} bytes`);

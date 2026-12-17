// Embed the GLBs and bundle the Three.js application + CSS with content hashes.
//
//   npm install        (once: three@0.180.0 + esbuild)
//   npm run build      -> assets/js/models.<hash>.js + assets/js/app.<hash>.js + assets/css/site.<hash>.css
//
// models.<hash>.js contains the GLBs as base64 so the site also works when
// index.html is opened straight from disk (file://), where fetch() of local
// binaries is blocked by the browser.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { MODELS } from './build-models.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const JS_DIR = path.join(ROOT, 'assets/js');
const CSS_DIR = path.join(ROOT, 'assets/css');

const hash8 = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 8);

function cleanOld(dir, pattern) {
  for (const name of fs.readdirSync(dir)) {
    if (pattern.test(name)) fs.unlinkSync(path.join(dir, name));
  }
}

// 1. Embed models -> assets/js/models.<hash>.js
const data = {};
let total = 0;
for (const name of MODELS) {
  const buf = fs.readFileSync(path.join(ROOT, 'assets/models', `${name}.glb`));
  total += buf.length;
  data[name] = buf.toString('base64');
}
const modelsJs = '/* Embedded 3D models (base64) for offline/static operation */\n'
  + `window.FERRIC_MODELS = ${JSON.stringify(data)};\n`;
const modelsFile = `models.${hash8(modelsJs)}.js`;
cleanOld(JS_DIR, /^models\.(?:data|[a-f0-9]{8})\.js$/);
fs.writeFileSync(path.join(JS_DIR, modelsFile), modelsJs);
console.log(`embedded ${MODELS.length} models, ${total} bytes glb -> ${modelsFile} (${modelsJs.length} bytes)`);

// 2. Bundle JS -> assets/js/app.<hash>.js
const jsRes = await build({
  entryPoints: [path.join(ROOT, 'src/main.js')],
  bundle: true,
  format: 'iife',
  target: 'es2020',
  write: false,
  minify: true,
  legalComments: 'none',
  logLevel: 'info',
});
const jsBuf = jsRes.outputFiles[0].contents;
const jsFile = `app.${hash8(jsBuf)}.js`;
cleanOld(JS_DIR, /^app\.(?:bundle|[a-f0-9]{8})\.js$/);
fs.writeFileSync(path.join(JS_DIR, jsFile), jsBuf);
console.log(`bundle -> ${jsFile} (${jsBuf.length} bytes)`);

// 3. Bundle & minify CSS -> assets/css/site.<hash>.css
const cssRes = await build({
  entryPoints: [path.join(CSS_DIR, 'site.css')],
  bundle: true,
  external: ['*.woff2'],
  write: false,
  minify: true,
  legalComments: 'none',
  logLevel: 'info',
});
const cssBuf = cssRes.outputFiles[0].contents;
const cssFile = `site.${hash8(cssBuf)}.css`;
cleanOld(CSS_DIR, /^site\.[a-f0-9]{8}\.css$/);
fs.writeFileSync(path.join(CSS_DIR, cssFile), cssBuf);
console.log(`css -> ${cssFile} (${cssBuf.length} bytes)`);

// 4. Update index.html asset references
const htmlPath = path.join(ROOT, 'index.html');
let html = fs.readFileSync(htmlPath, 'utf8');
html = html
  .replace(/assets\/css\/site(?:\.[a-f0-9]{8})?\.css/g, `assets/css/${cssFile}`)
  .replace(/assets\/js\/models\.(?:data|[a-f0-9]{8})\.js/g, `assets/js/${modelsFile}`)
  .replace(/assets\/js\/app\.(?:bundle|[a-f0-9]{8})\.js/g, `assets/js/${jsFile}`);
fs.writeFileSync(htmlPath, html);
console.log('updated index.html asset references');

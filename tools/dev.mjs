// Development server with live reload.
//
//   npm run dev
//
// - Re-embeds assets/models/*.glb into assets/js/models.data.js at startup
//   and whenever a GLB changes (after `npm run build:models`).
// - Rebuilds assets/js/app.bundle.js + scenes.bundle.js with esbuild on every src/ change.
// - Serves the site at http://localhost:5174 and reloads open pages after
//   each successful rebuild. Edits to index.html / site.css also reload.
//
// The served HTML gets a tiny EventSource snippet injected at runtime; the
// file on disk is untouched, so index.html still opens cleanly from file://.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { context } from 'esbuild';
import { MODELS } from './build-models.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 5174;

// --- embed models ---------------------------------------------------------
function embedModels() {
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
  console.log(`embedded ${MODELS.length} models (${total} bytes glb)`);
}

// --- live reload ----------------------------------------------------------
const clients = new Set();
function broadcast() {
  for (const res of clients) res.write('data: reload\n\n');
}

const RELOAD_SNIPPET = `<script>
/* injected by tools/dev.mjs — not part of the page on disk */
(() => {
  const es = new EventSource('/__dev/events');
  es.onmessage = (e) => { if (e.data === 'reload') location.reload(); };
})();
</script>`;

// --- static server --------------------------------------------------------
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.mp4': 'video/mp4',
  '.xml': 'application/xml',
  '.md': 'text/plain; charset=utf-8',
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (url.pathname === '/__dev/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
    });
    res.write(': connected\n\n');
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }

  let file = path.normalize(path.join(ROOT, decodeURIComponent(url.pathname)));
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' }).end('403');
    return;
  }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!fs.existsSync(file)) {
    res.writeHead(404, { 'Content-Type': 'text/plain' }).end('404');
    return;
  }

  const ext = path.extname(file).toLowerCase();
  let body = fs.readFileSync(file);
  if (ext === '.html') {
    const devHtml = body.toString('utf8')
      .replace(/assets\/css\/site\.[a-f0-9]{8}\.css/g, 'assets/css/site.css')
      .replace(/assets\/js\/models\.[a-f0-9]{8}\.js/g, 'assets/js/models.data.js')
      .replace(/assets\/js\/app\.[a-f0-9]{8}\.js/g, 'assets/js/app.bundle.js')
      .replace(/assets\/js\/scenes\.[a-f0-9]{8}\.js/g, 'assets/js/scenes.bundle.js')
      .replace('</body>', `${RELOAD_SNIPPET}\n</body>`);
    body = Buffer.from(devHtml);
  }
  // Range support so <video> seeking works locally exactly as it does
  // behind Cloudflare in production (no range = stalled/black player).
  const range = req.headers.range && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
  if (range && (range[1] || range[2])) {
    const size = body.length;
    let start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    let end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start > end || start >= size) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
      return;
    }
    res.writeHead(206, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store',
      'Accept-Ranges': 'bytes',
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Content-Length': end - start + 1,
    });
    res.end(body.subarray(start, end + 1));
    return;
  }

  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': 'no-store',
    'Accept-Ranges': 'bytes',
    'Content-Length': body.length,
  });
  res.end(body);
});

// --- esbuild watch --------------------------------------------------------
embedModels();

const reloadPlugin = {
  name: 'ferric-live-reload',
  setup(build) {
    build.onEnd((result) => {
      if (result.errors.length) {
        console.log('build failed — fix the error above; page not reloaded');
        return;
      }
      broadcast();
    });
  },
};
for (const [entry, outfile] of [
  ['src/main.js', 'assets/js/app.bundle.js'],
  ['src/scenes.js', 'assets/js/scenes.bundle.js'],
]) {
  const ctx = await context({
    entryPoints: [path.join(ROOT, entry)],
    bundle: true,
    format: 'iife',
    target: 'es2020',
    outfile: path.join(ROOT, outfile),
    sourcemap: 'inline',
    legalComments: 'none',
    logLevel: 'info',
    plugins: [reloadPlugin],
  });
  await ctx.watch();
}

// Re-embed GLBs when models change; reload on html/css edits.
const debounce = (fn, ms) => {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
};
fs.watch(path.join(ROOT, 'assets/models'), debounce(() => {
  try { embedModels(); broadcast(); } catch (err) { console.error(err.message); }
}, 300));
for (const file of ['index.html', path.join('assets', 'css', 'site.css')]) {
  fs.watch(path.join(ROOT, file), debounce(broadcast, 200));
}

server.listen(PORT, () => {
  console.log(`\n  ferric dev server → http://localhost:${PORT}`);
  console.log('  watching src/, assets/models/, index.html, assets/css/site.css');
  console.log('  (npm run build produces the clean production bundle)\n');
});

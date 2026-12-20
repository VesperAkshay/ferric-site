// Verify inline <script>/<style> CSP hashes in index.html match BOTH the
// meta Content-Security-Policy and _headers. Hashes are over the exact inner
// text, so line endings matter (see .gitattributes: LF everywhere).
//   npm run check:csp   (exit 1 on any mismatch)
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const headers = fs.readFileSync(path.join(ROOT, '_headers'), 'utf8');

const metaMatch = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/);
if (!metaMatch) { console.error('check-csp: no meta CSP found in index.html'); process.exit(1); }
const metaCsp = metaMatch[1];
const headerMatch = headers.match(/Content-Security-Policy:\s*(.+)/);
if (!headerMatch) { console.error('check-csp: no CSP found in _headers'); process.exit(1); }
const headerCsp = headerMatch[1];

for (const [name, csp] of [['meta CSP', metaCsp], ['_headers CSP', headerCsp]]) {
  if (csp.includes("'unsafe-inline'") || csp.includes("'unsafe-eval'")) {
    console.error(`check-csp: ${name} contains unsafe-inline/unsafe-eval — forbidden`);
    process.exit(1);
  }
}

const hash = (text) => 'sha256-' + crypto.createHash('sha256').update(text, 'utf8').digest('base64');
let failed = 0;
let checked = 0;

function verify(kind, inner) {
  checked++;
  const h = hash(inner);
  for (const [name, csp] of [['meta CSP', metaCsp], ['_headers CSP', headerCsp]]) {
    if (!csp.includes(`'${h}'`)) {
      console.error(`check-csp: inline ${kind} hash '${h}' missing from ${name} (check LF line endings)`);
      failed++;
    }
  }
}

for (const m of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
  const attrs = m[1];
  if (/\bsrc=/.test(attrs)) continue;
  if (/type="application\/ld\+json"/.test(attrs)) continue;
  verify('script', m[2]);
}
for (const m of html.matchAll(/<style([^>]*)>([\s\S]*?)<\/style>/g)) {
  verify('style', m[2]);
}

if (checked === 0) { console.error('check-csp: no inline script/style found — parser broken?'); process.exit(1); }
if (failed) { console.error(`check-csp: ${failed} mismatch(es) across ${checked} inline block(s)`); process.exit(1); }
console.log(`check-csp: OK — ${checked} inline block(s) hashed and present in meta CSP and _headers`);

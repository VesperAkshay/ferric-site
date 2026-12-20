// Generate optimized image derivatives with sharp (devDependency).
//   npm run optimize-images
// Sources stay in the repo; outputs are committed alongside them:
//   assets/img/apple-touch-icon.png  180x180 from ferric-icon.jpg
//   assets/img/favicon-32.png        32x32 from ferric-icon.jpg
//   assets/img/makers-mark.webp      from makers-mark.jpg
//   assets/previews/<model>.webp     from previews/<model>.png
//   assets/img/og-card.jpg           recompressed in place (1344x756, JPG for crawlers)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const p = (...a) => path.join(ROOT, ...a);
const kb = (f) => Math.round(fs.statSync(f).size / 1024) + ' KB';

await sharp(p('assets/img/ferric-icon.jpg')).resize(180, 180, { fit: 'cover' }).png({ compressionLevel: 9 }).toFile(p('assets/img/apple-touch-icon.png'));
console.log('apple-touch-icon.png', kb(p('assets/img/apple-touch-icon.png')));
await sharp(p('assets/img/ferric-icon.jpg')).resize(32, 32, { fit: 'cover' }).png({ compressionLevel: 9 }).toFile(p('assets/img/favicon-32.png'));
console.log('favicon-32.png', kb(p('assets/img/favicon-32.png')));

await sharp(p('assets/img/makers-mark.jpg')).webp({ quality: 82 }).toFile(p('assets/img/makers-mark.webp'));
console.log('makers-mark.webp', kb(p('assets/img/makers-mark.webp')), '(jpg', kb(p('assets/img/makers-mark.jpg')) + ')');

for (const name of ['forge_core', 'btree_rig', 'wal_drum', 'parity_seal']) {
  await sharp(p(`assets/previews/${name}.png`)).webp({ quality: 85 }).toFile(p(`assets/previews/${name}.webp`));
  console.log(`${name}.webp`, kb(p(`assets/previews/${name}.webp`)), '(png', kb(p(`assets/previews/${name}.png`)) + ')');
}

// og-card: recompress to <=~250 KB at same dimensions (quality ladder).
const ogSrc = p('assets/img/og-card.jpg');
for (const q of [82, 76, 70, 64]) {
  const buf = await sharp(ogSrc).resize(1344, 756, { fit: 'cover' }).jpeg({ quality: q, mozjpeg: true }).toBuffer();
  if (buf.length <= 250 * 1024 || q === 64) {
    fs.writeFileSync(ogSrc, buf);
    console.log('og-card.jpg recompressed q' + q, Math.round(buf.length / 1024) + ' KB');
    break;
  }
}

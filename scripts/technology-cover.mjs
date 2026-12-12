/** Local pixels -> bounded editorial WebP -> authenticated R2 -> Orbit reference.
 * No public upload endpoint, credential argument or remote source URL. */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { coverKey, isCover, validCoverBytes } from '../worker/src/technology-media.ts';

export async function prepareCover(input, tur, alt, kaynak) {
  if (!input.length || input.length > 16 * 1024 * 1024) throw new Error('Girdi en fazla 16 MiB olabilir.');
  const image = sharp(input, { limitInputPixels: 24_000_000, failOn: 'warning' });
  const meta = await image.metadata();
  if (!['png', 'jpeg', 'webp'].includes(meta.format) || (meta.pages ?? 1) !== 1 ||
      meta.autoOrient.width < 960 || meta.autoOrient.height < 540) {
    throw new Error('En az 960×540 boyutunda tek kare PNG, JPEG veya WebP gerekli.');
  }
  // Sharp strips source metadata by default, including GPS and EXIF.
  const target = image.autoOrient().resize(1600, 900, { fit: 'cover' }).flatten({ background: '#ffffff' });
  for (const quality of [84, 76, 68, 58]) {
    const bytes = await target.clone().webp({ quality }).toBuffer();
    if (!validCoverBytes(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length))) continue;
    const gorsel = { sha256: createHash('sha256').update(bytes).digest('hex'), alt, kaynak, tur };
    if (!isCover(gorsel)) throw new Error('Tür, alternatif metin veya kaynak geçersiz.');
    return { bytes, gorsel };
  }
  throw new Error('Bu görsel 600 KiB sınırında uygun WebP olarak hazırlanamadı.');
}

async function stage([environment, path, kind, alt, credit, ...extra]) {
  if (!['local', 'staging', 'production'].includes(environment) || !credit || extra.length) {
    throw new Error('Kullanım: npm run --silent haber:gorsel -- local|staging|production DOSYA ai|illustration|photo "Alternatif metin" "Kaynak"');
  }
  const source = await stat(path);
  if (!source.isFile() || source.size > 16 * 1024 * 1024) throw new Error('En fazla 16 MiB yerel dosya gerekli.');
  const { bytes, gorsel } = await prepareCover(await readFile(path), kind, alt, credit);
  const staging = environment === 'staging';
  const bucket = staging ? 'haber-gorseller-staging' : 'haber-gorseller';
  const result = spawnSync(process.execPath, [
    'node_modules/wrangler/bin/wrangler.js', 'r2', 'object', 'put', bucket + '/' + coverKey(gorsel),
    '--pipe', '--content-type', 'image/webp', environment === 'local' ? '--local' : '--remote',
    '--config', staging ? 'wrangler.staging.jsonc' : 'wrangler.ssr.jsonc',
  ], { input: bytes, cwd: fileURLToPath(new URL('../', import.meta.url)), timeout: 90_000 });
  if (result.status !== 0) throw new Error('R2 yüklemesi başarısız. Ortam, bağlantı ve R2 yazma yetkisini kontrol edin.');
  console.log(JSON.stringify({ gorsel }));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  stage(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

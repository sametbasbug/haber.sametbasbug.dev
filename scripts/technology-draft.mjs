/** Offline check for a writer's JSON handoff. Never contacts Orbit, D1 or R2. */
import { validateTechnologyArticle } from '../worker/src/technology-contract.ts';

async function readDraft() {
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > 160 * 1024) throw new Error('Girdi 160 KiB sınırını aşıyor.');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new Error('stdin üzerinden tek bir JSON haber nesnesi bekleniyor.');
  }
}

try {
  const { errors, article } = validateTechnologyArticle(await readDraft());
  if (!article) throw new Error(errors.join('\n'));
  const { metin, kategori, kaynaklar, gorsel } = article;
  // Emit only Orbit input fields, never calculated metadata or a byline.
  console.log(JSON.stringify({ metin, kategori, kaynaklar, gorsel }));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

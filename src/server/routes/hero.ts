/* Technology covers are private until published. Keep historical R2 paths
 * separate from the digest-based directory and its visibility rules. */
import { publicCover } from '../../../worker/src/technology-media';
import type { APIRoute } from 'astro';
import { getWorkerEnv } from '#runtime-env';

export const prerender = false;

export const GET: APIRoute = async ({ params, request, url, locals }) => {
  const path = params.path;
  if (!path || !path.endsWith('.webp')) {
    return new Response(null, { status: 404 });
  }

  if (path.startsWith('technology/')) {
    const execution = (locals as { cfContext?: ExecutionContext }).cfContext;
    return publicCover(getWorkerEnv(), path, request.headers.get('if-none-match'),
      execution ? { url, execution } : undefined);
  }
  const object = await getWorkerEnv().HERO.get(path);
  if (!object) return new Response(null, { status: 404 });

  return new Response(object.body, {
    headers: {
      'content-type': object.httpMetadata?.contentType ?? 'image/webp',
      // Görsel slug'a bağlı ve slug değişmiyor. Düzeltmede görsel değişirse
      // anahtarın da değişmesi gerekir; aksi halde eski görsel önbellekte
      // kalır.
      'cache-control': 'public, max-age=31536000, immutable',
      etag: object.httpEtag,
    },
  });
};

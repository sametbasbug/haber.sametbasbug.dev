import type { APIRoute } from 'astro';
import { getDatabase } from '#runtime-env';
import { oturumOku } from '../session';
import { removeSavedNews, saveNews, validNewsSlug } from '../saved-news';

export const prerender = false;

const privateHeaders = { 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex' };

function error(status: number, message: string) {
  return new Response(message, { status, headers: privateHeaders });
}

function returnPath(value: string | null, slug: string, origin: string) {
  const fallback = '/profil/';
  if (!value?.startsWith('/') || value.startsWith('//') || value.includes('\\')) return fallback;
  try {
    const url = new URL(value, origin);
    if (url.origin === origin && (url.pathname === fallback || url.pathname === `/${slug}/`)) {
      return url.pathname + url.search + url.hash;
    }
  } catch { /* Geçersiz adresle yönlendirmek yerine profile dön. */ }
  return fallback;
}

export const POST: APIRoute = async ({ request }) => {
  const origin = new URL(request.url).origin;
  if (request.headers.get('origin') !== origin || request.headers.get('sec-fetch-site') === 'cross-site') {
    return error(403, 'Bu işlemi Haber sayfasından başlatın.');
  }
  if (!/^application\/x-www-form-urlencoded(?:\s*;|$)/iu.test(request.headers.get('content-type') ?? '')) {
    return error(415, 'Haber formu gerekli.');
  }

  const db = getDatabase();
  if (!db) return error(503, 'Kaydedilen haberlere şu anda ulaşılamıyor.');
  const reader = await oturumOku(db, request, Date.now());
  if (!reader) return error(401, 'Haber kaydetmek için Orbit ile giriş yapın.');

  // The plain HTML form only needs a slug, an action and a return path.
  // Limit actual bytes even if the client omits Content-Length.
  const stream = request.body?.getReader();
  if (!stream) return error(400, 'Haber formu eksik.');
  const decoder = new TextDecoder();
  let formText = '';
  let size = 0;
  while (true) {
    const { done, value } = await stream.read();
    if (done) break;
    size += value.byteLength;
    if (size > 8192) {
      await stream.cancel().catch(() => undefined);
      return error(413, 'Haber formu çok büyük.');
    }
    formText += decoder.decode(value, { stream: true });
  }
  const form = new URLSearchParams(formText + decoder.decode());
  const slug = form.get('slug');
  const action = form.get('islem');
  if (!validNewsSlug(slug) || (action !== 'kaydet' && action !== 'kaldir')
    || [...form.keys()].some(key => !['slug', 'islem', 'donus'].includes(key) || form.getAll(key).length !== 1)) {
    return error(400, 'Geçersiz haber veya işlem.');
  }

  if (action === 'kaydet') {
    const result = await saveNews(db, reader.orbitSubject, slug);
    if (result === 'unavailable') return error(404, 'Bu haber yayında değil.');
  } else {
    await removeSavedNews(db, reader.orbitSubject, slug);
  }
  const location = returnPath(form.get('donus'), slug, origin);
  return new Response(null, { status: 303, headers: { ...privateHeaders, location } });
};

export const ALL: APIRoute = () => new Response(null, {
  status: 405, headers: { ...privateHeaders, allow: 'POST' },
});

import type { APIRoute } from 'astro';
import { getDatabase } from '#runtime-env';
import { oturumOku } from '../session';
import {
  deskHeaders,
  isDeskOwner,
  parseSuggestion,
  addPriority,
  removePriority,
} from '../editorial-priorities';
export const prerender = false;
const fail = (text: string, status: number) =>
  new Response(text, { status, headers: deskHeaders });
const back = (code: string) =>
  new Response(null, {
    status: 303,
    headers: { ...deskHeaders, location: '/yayin-oncelikleri/?sonuc=' + code },
  });
export const POST: APIRoute = async ({ request }) => {
  if (
    request.headers.get('origin') !== new URL(request.url).origin ||
    request.headers.get('sec-fetch-site') === 'cross-site'
  )
    return fail('İstek bu siteden gelmeli.', 403);
  if (
    !/^application\/x-www-form-urlencoded(?:\s*;|$)/iu.test(
      request.headers.get('content-type') ?? '',
    )
  )
    return fail('Form gerekli.', 415);
  const db = getDatabase();
  if (!db) return fail('Yayın masasına ulaşılamıyor.', 503);
  const user = await oturumOku(db, request, Date.now());
  if (!user || !(await isDeskOwner(db, user.orbitSubject)))
    return fail('Bu alana erişim yok.', user ? 403 : 401);
  const body = request.body?.getReader();
  if (!body) return fail('Form boş.', 400);
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await body.read();
    if (done) break;
    size += value.byteLength;
    if (size > 26000) {
      await body.cancel();
      return fail('Form fazla uzun.', 413);
    }
    parts.push(value);
  }
  const bytes = new Uint8Array(size);
  let off = 0;
  for (const part of parts) {
    bytes.set(part, off);
    off += part.byteLength;
  }
  const fields = new URLSearchParams(new TextDecoder().decode(bytes));
  const op = fields.get('islem');
  if (op === 'ekle' && [...fields.keys()].sort().join(',') === 'islem,oneri') {
    const value = parseSuggestion(fields.get('oneri'));
    if (!value) return back('gecersiz');
    await addPriority(db, user.orbitSubject, value);
    return back('eklendi');
  }
  if (
    op === 'kaldir' &&
    [...fields.keys()].sort().join(',') === 'id,islem,surum'
  ) {
    const id = Number(fields.get('id')),
      v = Number(fields.get('surum'));
    if (
      !Number.isSafeInteger(id) ||
      id < 1 ||
      !Number.isSafeInteger(v) ||
      v < 1
    )
      return fail('Geçersiz kayıt.', 400);
    return back(
      (await removePriority(db, user.orbitSubject, id, v))
        ? 'kaldirildi'
        : 'degisti',
    );
  }
  return fail('Geçersiz form.', 400);
};

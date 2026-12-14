/** Only the authenticated preparation tool writes to R2. Orbit carries a
 * digest and editorial metadata, never a URL, an R2 key or an encoded file. */
export interface Cover {
  sha256: string;
  alt: string;
  kaynak: string;
  tur: 'ai' | 'illustration' | 'photo';
}

export const MAX_COVER_BYTES = 600 * 1024;
const KEY = /^technology\/([a-f0-9]{64})\.webp$/u;
const PREFIX = '/images/generated/';
export const coverKey = (cover: Cover) => 'technology/' + cover.sha256 + '.webp';
export const coverUrl = (cover: Cover) => PREFIX + coverKey(cover);

function plain(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim() === value && value.length > 0 &&
    value.length <= max && !/[<>\p{Cc}\p{Cf}]/u.test(value);
}

export function isCover(value: unknown): value is Cover {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const c = value as Record<string, unknown>;
  return Object.keys(c).sort().join(',') === 'alt,kaynak,sha256,tur' &&
    typeof c.sha256 === 'string' && /^[a-f0-9]{64}$/u.test(c.sha256) &&
    plain(c.alt, 300) && plain(c.kaynak, 160) &&
    (c.tur === 'ai' || c.tur === 'illustration' || c.tur === 'photo');
}

interface StoredCover {
  hero_image: string | null;
  hero_alt: string | null;
  hero_credit: string | null;
  hero_kind: string | null;
}

export function storedCover(row: StoredCover): Cover | undefined {
  const path = row.hero_image;
  if (!path?.startsWith(PREFIX)) return;
  const sha256 = KEY.exec(path.slice(PREFIX.length))?.[1];
  const cover = { sha256, alt: row.hero_alt, kaynak: row.hero_credit, tur: row.hero_kind };
  if (isCover(cover)) return cover;
}

// Our local encoder always emits one opaque VP8 keyframe. Reject animation,
// extra chunks (including EXIF), unbounded dimensions and header-only files.
export function validCoverBytes(bytes: ArrayBuffer): boolean {
  if (bytes.byteLength < 40 || bytes.byteLength > MAX_COVER_BYTES) return false;
  const v = new DataView(bytes);
  const size = v.getUint32(16, true);
  return v.getUint32(0) === 0x52494646 && v.getUint32(4, true) === bytes.byteLength - 8 &&
    v.getUint32(8) === 0x57454250 && v.getUint32(12) === 0x56503820 &&
    size + 20 + (size & 1) === bytes.byteLength && (v.getUint8(20) & 1) === 0 &&
    v.getUint8(23) === 0x9d && v.getUint16(24) === 0x012a &&
    v.getUint16(26, true) === 1600 && v.getUint16(28, true) === 900;
}

type Bindings = { HERO: R2Bucket; DB: D1Database };
export async function verifiedCoverBytes(bucket: R2Bucket, sha256: string): Promise<ArrayBuffer | null> {
  const object = await bucket.get('technology/' + sha256 + '.webp');
  if (!object) return null;
  if (object.size > MAX_COVER_BYTES || object.httpMetadata?.contentType !== 'image/webp') {
    await object.body.cancel();
    return null;
  }
  const bytes = await object.arrayBuffer();
  if (!validCoverBytes(bytes)) return null;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, x => x.toString(16).padStart(2, '0')).join('') === sha256 ? bytes : null;
}

type CacheContext = { url: URL; execution: Pick<ExecutionContext, 'waitUntil'> };
const COVER_CACHE = 'haber-verified-covers-v1';

/** Staged and withdrawn covers are not public, even with a known digest. */
export async function publicCover(
  env: Bindings, path: string, ifNoneMatch: string | null = null, cacheContext?: CacheContext,
): Promise<Response> {
  const sha256 = KEY.exec(path)?.[1];
  const absent = () => new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } });
  if (!sha256) return absent();
  const active = await env.DB.prepare(
    "SELECT 1 FROM articles WHERE hero_image=? AND publication_era='technology' AND is_draft=0 AND hero_suppressed=0 LIMIT 1",
  ).bind(PREFIX + path).first();
  if (!active) return absent();
  // Cache only verified bytes, never the D1 visibility decision. Keep this
  // cache private to the Worker and ignore request headers and query strings.
  const key = cacheContext && new Request(new URL(PREFIX + path, cacheContext.url.origin));
  const cache = key && typeof caches !== 'undefined'
    ? await caches.open(COVER_CACHE).catch(() => undefined) : undefined;
  const hit = key && cache ? await cache.match(key).catch(() => undefined) : undefined;
  const etag = '"' + sha256 + '"';
  const headers = {
    'cache-control': 'private, max-age=0, must-revalidate', etag,
    'server-timing': hit ? 'cover;desc="edge"' : 'cover;desc="r2"',
  };
  const unchanged = ifNoneMatch?.split(',').some(tag => ['*', etag, 'W/' + etag].includes(tag.trim()));
  const imageHeaders = { 'content-type': 'image/webp', 'x-content-type-options': 'nosniff' };
  if (hit) {
    if (unchanged) {
      // Drain neither the cached body nor R2 for a browser revalidation.
      cacheContext?.execution.waitUntil(hit.body?.cancel().catch(() => {}) ?? Promise.resolve());
      return new Response(null, { status: 304, headers });
    }
    return new Response(hit.body, { headers: { ...headers, ...imageHeaders } });
  }

  const bytes = await verifiedCoverBytes(env.HERO, sha256);
  if (!bytes) return absent();
  if (cache && key && cacheContext) {
    const stored = new Response(bytes, { headers: { ...imageHeaders, 'cache-control': 'public, max-age=300' } });
    cacheContext.execution.waitUntil(cache.put(key, stored).catch(() => {}));
  }
  if (unchanged) return new Response(null, { status: 304, headers });
  return new Response(bytes, { headers: { ...headers, ...imageHeaders } });
}

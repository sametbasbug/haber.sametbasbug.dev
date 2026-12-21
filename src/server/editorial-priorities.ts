import { validNewsSlug } from './saved-news.ts';

type Priority = {
  id: number;
  suggestion: string;
  kind: 'topic' | 'link';
  note: string;
  article_slug: string | null;
  live_title: string | null;
  version: number;
  created_at: number;
  updated_at: number;
};
export const deskHeaders = {
  'cache-control': 'private, no-store',
  'x-robots-tag': 'noindex, nofollow',
  'referrer-policy': 'same-origin',
};
export async function isDeskOwner(db: D1Database, owner: string) {
  return Boolean(
    await db
      .prepare(
        'SELECT 1 FROM newsroom_administrators WHERE orbit_subject=? AND disabled_at IS NULL',
      )
      .bind(owner)
      .first(),
  );
}
export async function isDeskAgent(
  db: D1Database,
  owner: string,
  actor: string,
) {
  return Boolean(
    await db
      .prepare(
        `SELECT 1 FROM editorial_priority_agents g
    JOIN publishers p ON p.subject=g.actor_subject AND p.acts_for=g.owner_subject
    JOIN newsroom_administrators a ON a.orbit_subject=g.owner_subject
    WHERE g.actor_subject=? AND g.owner_subject=? AND p.may_publish=1 AND p.disabled_at IS NULL AND a.disabled_at IS NULL`,
      )
      .bind(actor, owner)
      .first(),
  );
}
export function parseSuggestion(
  value: unknown,
): { text: string; kind: 'link' | 'topic' } | null {
  if (typeof value !== 'string' || /[\u0000-\u001f\u007f]/u.test(value))
    return null;
  const text = value.trim();
  if (!text || text.length > 2048) return null;
  if (/^https?:/iu.test(text)) {
    if (!/^https?:\/\/[^/\s]/iu.test(text) || /[\s\\]/u.test(text)) return null;
    try {
      const u = new URL(text);
      return u.hostname && !u.username && !u.password
        ? { text, kind: 'link' }
        : null;
    } catch {
      return null;
    }
  }
  if (
    text.startsWith('//') ||
    /^(?:[a-z][a-z\d+.-]*:\/\/|(?:javascript|data|file|blob|vbscript|mailto):)/iu.test(
      text,
    ) ||
    text.length > 500
  )
    return null;
  return { text, kind: 'topic' };
}
export async function addPriority(
  db: D1Database,
  owner: string,
  value: NonNullable<ReturnType<typeof parseSuggestion>>,
) {
  const now = Date.now();
  await db
    .prepare(
      'INSERT INTO editorial_priorities(owner_subject,suggestion,kind,created_at,updated_at) VALUES(?,?,?,?,?)',
    )
    .bind(owner, value.text, value.kind, now, now)
    .run();
}
export async function removePriority(
  db: D1Database,
  owner: string,
  id: number,
  rev: number,
) {
  const r = await db
    .prepare(
      'DELETE FROM editorial_priorities WHERE owner_subject=? AND id=? AND version=?',
    )
    .bind(owner, id, rev)
    .run();
  return r.meta.changes === 1;
}
export async function readPriorities(
  db: D1Database,
  owner: string,
  activeOnly: boolean,
  offset: number,
  limit: number,
) {
  const r = await db
    .prepare(
      `SELECT p.id,p.suggestion,p.kind,p.note,p.article_slug,p.version,p.created_at,p.updated_at,a.title AS live_title
    FROM editorial_priorities p LEFT JOIN articles a ON a.slug=p.article_slug AND a.publication_era='technology' AND a.is_draft=0
    WHERE p.owner_subject=? ${activeOnly ? 'AND p.article_slug IS NULL' : ''}
    ORDER BY (p.article_slug IS NOT NULL), p.id ${activeOnly ? 'ASC' : 'DESC'} LIMIT ? OFFSET ?`,
    )
    .bind(owner, limit + 1, offset)
    .all<Priority>();
  return { items: r.results.slice(0, limit), more: r.results.length > limit };
}
const safeInt = (n: unknown): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n);
export async function priorityAction(
  db: D1Database,
  owner: string,
  op: string,
  data: Record<string, unknown>,
): Promise<Response> {
  const json = (output: unknown, status = 200) =>
    Response.json(output, { status, headers: deskHeaders });
  if (op === 'haber.oncelikleriOku') {
    const { offset = 0, limit = 30 } = data;
    if (
      Object.keys(data).some((k) => !['offset', 'limit'].includes(k)) ||
      !safeInt(offset) ||
      offset < 0 ||
      !safeInt(limit) ||
      limit < 1 ||
      limit > 50
    )
      return json({ error: 'Geçersiz sayfalama.' }, 400);
    const rows = await readPriorities(db, owner, true, offset, limit);
    return json({
      oncelikler: rows.items.map((p) => ({
        id: p.id,
        surum: p.version,
        tur: p.kind === 'link' ? 'baglanti' : 'konu',
        oneri: p.suggestion,
        not: p.note,
      })),
      sonrakiOffset: rows.more ? offset + limit : null,
    });
  }
  const { id, surum, not, slug } = data;
  if (
    Object.keys(data).some(
      (k) => !['id', 'surum', 'not', 'slug'].includes(k),
    ) ||
    !safeInt(id) ||
    id < 1 ||
    !safeInt(surum) ||
    surum < 1 ||
    'not' in data === 'slug' in data
  )
    return json(
      {
        error:
          'Bir kayıt, güncel sürüm ve yalnızca not veya haber slug’ı gerekli.',
      },
      400,
    );
  let r;
  if ('not' in data) {
    if (
      typeof not !== 'string' ||
      !not.trim() ||
      not.trim().length > 320 ||
      /[\u0000-\u001f\u007f]/u.test(not)
    )
      return json({ error: 'Kısa, tek satırlık bir not gerekli.' }, 400);
    r = await db
      .prepare(
        'UPDATE editorial_priorities SET note=?,version=version+1,updated_at=? WHERE owner_subject=? AND id=? AND version=? AND article_slug IS NULL',
      )
      .bind(not.trim(), Date.now(), owner, id, surum)
      .run();
  } else {
    if (typeof slug !== 'string' || !validNewsSlug(slug))
      return json({ error: 'Geçersiz haber adresi.' }, 400);
    r = await db
      .prepare(
        `UPDATE editorial_priorities SET article_slug=?,version=version+1,updated_at=?
      WHERE owner_subject=? AND id=? AND version=? AND article_slug IS NULL
      AND EXISTS (SELECT 1 FROM articles WHERE slug=? AND publication_era='technology' AND is_draft=0)`,
      )
      .bind(slug, Date.now(), owner, id, surum, slug)
      .run();
  }
  return r.meta.changes === 1
    ? json({ id, surum: surum + 1 })
    : json(
        { error: 'Kayıt veya haber artık uygun değil. Listeyi yenileyin.' },
        409,
      );
}

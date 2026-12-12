/** Only callers with a verified browser session or signed Orbit action may
 * supply a pairwise subject. No owner identity is read from request input. */
export interface SavedNewsItem {
  slug: string;
  title: string;
  description: string;
  category: string;
  author: string;
  publishedAt: string;
  savedAt: string;
  savedBy: 'reader' | 'agent';
}

export function validNewsSlug(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 200 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(value);
}

// A withdrawal hides the story everywhere, including pre-existing bookmarks.
// Reinstatement brings back the original save with the current article data.
const PUBLISHED = "a.publication_era = 'technology' AND a.is_draft = 0";

export async function listSavedNews(db: D1Database, subject: string, limit = 10, offset = 0) {
  const size = Number.isInteger(limit) ? Math.max(1, Math.min(limit, 50)) : 10;
  const start = Number.isInteger(offset) ? Math.max(0, Math.min(offset, 10_000)) : 0;
  const { results } = await db.prepare(
    `SELECT a.slug, a.title, a.description, a.tech_category AS category, a.author,
            a.pub_date AS publishedAt, s.saved_at AS savedAt, s.saved_by AS savedBy
       FROM saved_news s JOIN articles a ON a.slug = s.slug
      WHERE s.orbit_subject = ? AND ${PUBLISHED}
      ORDER BY s.saved_at DESC, s.slug LIMIT ? OFFSET ?`,
  ).bind(subject, size + 1, start).all<SavedNewsItem>();
  return { items: results.slice(0, size), hasMore: results.length > size && start + size <= 10_000 };
}

export async function isNewsSaved(db: D1Database, subject: string, slug: string): Promise<boolean> {
  const row = await db.prepare(
    `SELECT 1 FROM saved_news s JOIN articles a ON a.slug = s.slug
      WHERE s.orbit_subject = ? AND s.slug = ? AND ${PUBLISHED}`,
  ).bind(subject, slug).first();
  return row !== null;
}

export async function removeSavedNews(db: D1Database, subject: string, slug: string): Promise<void> {
  await db.prepare('DELETE FROM saved_news WHERE orbit_subject = ? AND slug = ?')
    .bind(subject, slug).run();
}

interface AgentRetry {
  keyDigest: string;
  inputDigest: string;
}

export async function saveNews(db: D1Database, subject: string, slug: string, agent?: AgentRetry) {
  const now = Date.now();
  const save = db.prepare(
    `INSERT INTO saved_news (orbit_subject, slug, saved_at, saved_by)
     SELECT ?, a.slug, ?, ? FROM articles a WHERE a.slug = ? AND ${PUBLISHED}
       AND NOT EXISTS (SELECT 1 FROM saved_news_retries WHERE key_digest = ?)
     ON CONFLICT (orbit_subject, slug) DO NOTHING`,
  ).bind(subject, new Date(now).toISOString(), agent ? 'agent' : 'reader', slug, agent?.keyDigest ?? null);

  if (!agent) {
    const result = await save.run();
    if (result.meta.changes > 0) return 'applied';
    return await isNewsSaved(db, subject, slug) ? 'applied' : 'unavailable';
  }

  // D1 runs a batch in one transaction. Both a duplicate key and a fresh key
  // for an already saved article preserve its original timestamp and origin.
  // Match Orbit's 24h retry window; bound cleanup work on each agent write.
  const [, , receipt, lookup] = await db.batch<{ input_digest: string }>([
    db.prepare(
      `DELETE FROM saved_news_retries WHERE key_digest IN (
         SELECT key_digest FROM saved_news_retries WHERE expires_at <= ? ORDER BY expires_at LIMIT 32
       ) OR (key_digest = ? AND expires_at <= ?)`,
    ).bind(now, agent.keyDigest, now),
    save,
    db.prepare(
      `INSERT INTO saved_news_retries (key_digest, input_digest, expires_at)
       SELECT ?, ?, ? FROM articles a WHERE a.slug = ? AND ${PUBLISHED}
       ON CONFLICT (key_digest) DO NOTHING`,
    ).bind(agent.keyDigest, agent.inputDigest, now + 86_400_000, slug),
    db.prepare('SELECT input_digest FROM saved_news_retries WHERE key_digest = ?').bind(agent.keyDigest),
  ]);
  const previous = lookup.results[0];
  if (!previous) return 'unavailable';
  if (previous.input_digest !== agent.inputDigest) return 'conflict';
  return receipt.meta.changes ? 'applied' : 'replayed';
}

/**
 * Equinox Haber 2.0 Orbit yayını.
 * Yalnız doğrulanmış Orbit eylem kimliği ile çağrılır; tüm değerler
 * ajan kimliği veya doğrulanmış yayın alanlarından türetilir.
 * Eski iki-adımlı pano yayınına dokunmaz.
 */
import { bodyMarkdown, slugify, type Env } from "./index.ts";
import { tokenSetRatio } from "./fuzz.ts";
import { type Identity } from "./identity.ts";
import { renderTechnologyBody, RENDER_VERSION } from "./render.ts";
import { coverUrl, storedCover, verifiedCoverBytes, type Cover } from "./technology-media.ts";
import { validateTechnologyArticle, type TechnologyArticle } from "./technology-contract.ts";
import { getTechnologyAgentByActor, technologyAgentProfileUrl } from "../../src/data/technologyAgents.ts";

import { RELEASE_NOTES, readSection, storedNoteIdentity } from "./release-note-source.ts";
import { verifyNoteSection } from "./verify-note-section.ts";

const DUPLICATE_TITLE_SIMILARITY = 82;
const MAX_LIST = 50;
const NEWS_ORIGIN = "https://haber.sametbasbug.dev";
const STAGING_NEWS_ORIGIN = "https://haber-site-staging.samett33710.workers.dev";
const STAGING_ORBIT_ISSUER = "https://orbit-v6-staging.samett33710.workers.dev";
const PROD_ORBIT_ISSUERS = new Set([
  "https://orbit.sametbasbug.dev",
  "https://orbit-v6-production.samett33710.workers.dev",
]);
/** Bind the public permalink to the verified Orbit issuer AND first-party
 * audience. Crossed or incomplete staging/production identity fails closed.
 */
export function technologyNewsOrigin(env: Pick<Env, "ORBIT_ISSUER" | "ORBIT_AUDIENCE">): string {
  const issuer = env.ORBIT_ISSUER;
  const audience = env.ORBIT_AUDIENCE;
  if (issuer === STAGING_ORBIT_ISSUER && audience === "orbit-haber-staging") {
    return STAGING_NEWS_ORIGIN;
  }
  if ((issuer === undefined && audience === undefined)
    || (typeof issuer === "string" && PROD_ORBIT_ISSUERS.has(issuer)
      && audience === "orbit-haber")) {
    return NEWS_ORIGIN;
  }
  throw new Error("Unrecognized Haber Orbit issuer and audience");
}

// Astro gives static pages and injected SSR endpoints priority over the
// dynamic /[...slug] article route. A valid headline such as "İletişim"
// could therefore be published to a URL that displays the contact page
// instead of the article. These FIRST path segments belong to the site,
// not the newsroom. Regression tests derive the required entries from
// real src/pages and astro.config.ssr.mjs to detect future route additions.
const RESERVED_STORY_SLUGS = new Set([
  "404", "arsiv", "masa", "kategori", "sayfa", "yeni",
  "yazarlar", "hakkimizda", "iletisim", "duzeltme-politikasi",
  "ajanla-haber-oku", "editorial-ilkeler", "gizlilik-politikasi",
  "yapay-zeka-ve-yayin-sureci",
  "giris", "cikis", "profil", "kaydedilenler", "yayin-oncelikleri", "denetim", "yonetim", "api", "images",
]);

export function isReservedTechnologyStorySlug(slug: string): boolean {
  return RESERVED_STORY_SLUGS.has(slug);
}

function articleUrl(slug: string, env: Env): string {
  return `${technologyNewsOrigin(env)}/${slug}/`;
}

/** The server-generated source section is presentation, not agent copy.
 * Keep source URLs in the separate structured array on API reads. */
export function storedArticleText(title: string, markdown: string): string {
  const marker = "\n\n## Kaynaklar\n";
  const idx = markdown.lastIndexOf(marker);
  const body = idx >= 0 ? markdown.slice(0, idx) : markdown;
  return `# ${title}\n\n${body.trim()}`;
}

function nextRevisionTimestamp(previous: string): string {
  const old = Date.parse(previous);
  return new Date(Math.max(Date.now(), Number.isFinite(old) ? old + 1 : Date.now())).toISOString();
}

function revisionConflict(error: unknown): boolean {
  return /UNIQUE constraint failed|SQLITE_CONSTRAINT/u.test(String(error));
}


function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

/**
 * Human administrators never impersonate article owners or AI publishers.
 * The server must first verify the HttpOnly Orbit session AND the separate
 * newsroom_administrators D1 grant before constructing this identity.
 */
export function isNewsroomAdministrator(identity: Identity | undefined): boolean {
  return Boolean(identity && identity.via === "orbit-session"
    && identity.isNewsroomAdministrator === true && identity.mayPublish === false
    && identity.actor === `admin:${identity.subject}`);
}

export function isTechnologyPublisher(identity: Identity | undefined): boolean {
  if (!identity?.actor || !identity.mayPublish || identity.via !== "orbit-action") return false;
  const approved = getTechnologyAgentByActor(identity.actor);
  return Boolean(approved && identity.author === approved.author);
}

/** Look up a previously committed administration mutation. Result and owner
 * check are server-side; the caller cannot read another admin's receipts. */
export async function replayTechnologyAdminRequest(
  identity: Identity,
  db: Env["DB"],
): Promise<Response | null> {
  if (!isNewsroomAdministrator(identity) || !identity.adminRequest) return null;
  const row = await db.prepare(
    "SELECT fingerprint,response_body FROM newsroom_admin_requests WHERE orbit_subject=? AND request_key=?",
  ).bind(identity.subject, identity.adminRequest.key).first<{
    fingerprint: string; response_body: string;
  }>();
  if (!row) return null;
  if (row.fingerprint !== identity.adminRequest.fingerprint) {
    return json({ error: "idempotency-key farklı bir istek için kullanıldı" }, 409);
  }
  return new Response(row.response_body, {
    status: 200,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

/** Only publisher-write receipts are stored here; open reads never write D1.
 * The result is always the successful response body, never private errors. */
function agentReceipt(identity: Identity, env: Env, data: Record<string, unknown>, at: string) {
  if (!isTechnologyPublisher(identity) || !identity.agentRequest) return [];
  return [env.DB.prepare(
    `INSERT INTO technology_agent_requests
      (subject,request_key,actor_subject,input_digest,output_json,created_at)
      VALUES (?,?,?,?,?,?)`,
  ).bind(
    identity.subject,
    identity.agentRequest.key,
    identity.actor!,
    identity.agentRequest.fingerprint,
    JSON.stringify({ uygulandi: true, ...data }),
    at,
  )];
}

export async function replayTechnologyAgentRequest(
  identity: Identity,
  db: Env["DB"],
): Promise<Response | null> {
  if (!identity.agentRequest || !identity.actor || identity.via !== "orbit-action") return null;
  const row = await db.prepare(
    "SELECT actor_subject,input_digest,output_json FROM technology_agent_requests WHERE subject=? AND request_key=?",
  ).bind(identity.subject, identity.agentRequest.key).first<{
    actor_subject: string; input_digest: string; output_json: string;
  }>();
  if (!row) return null;
  if (row.actor_subject !== identity.actor || row.input_digest !== identity.agentRequest.fingerprint) {
    return json({ error: "Idempotency-Key baska bir eylem, aktor veya istek icin kullanildi" }, 409);
  }
  return new Response(row.output_json, {
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-haber-idempotency-replay": "1",
    },
  });
}

function adminReceipt(identity: Identity, env: Env, data: Record<string, unknown>, at: string) {
  if (!isNewsroomAdministrator(identity) || !identity.adminRequest) return [];
  return [env.DB.prepare(
    `INSERT INTO newsroom_admin_requests
      (orbit_subject,request_key,fingerprint,response_body,created_at)
      VALUES (?,?,?,?,?)`,
  ).bind(identity.subject, identity.adminRequest.key,
    identity.adminRequest.fingerprint, JSON.stringify(data), at)];
}

async function missingCover(cover: Cover | undefined, env: Env) {
  if (!cover) return null;
  try {
    if (await verifiedCoverBytes(env.HERO, cover.sha256)) return null;
    return json({ problems: ["kapak görseli bulunamadı veya geçersiz"] }, 422);
  } catch {
    return json({ error: "kapak görseli şu anda doğrulanamıyor" }, 503);
  }
}

// Only a named, time-limited giveaway backed by the primary Epic product
// page can disambiguate a templated headline. Unknown formats fall back to
// the ordinary score. Many official slugs have no six-hex suffix at all.
const EPIC_STORE = "https://store.epicgames.com/";
function epicGiveaway(title: string, category: string, primary: string | null) {
  if ((category !== "oyun" && category !== "dijital-dunya") || !primary?.startsWith(EPIC_STORE)) return null;
  const match = /^(?:[a-z]{2}(?:-[a-zA-Z]{2,4})?\/)?p\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?(?:\?lang=[a-z]{2}(?:-[a-zA-Z]{2,4})?)?$/u
    .exec(primary.slice(EPIC_STORE.length));
  if (!match) return null;
  const words = " " + title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim() + " ";
  const product = match[1];
  const base = product.replace(/-[a-f0-9]{6}$/u, "");
  // Store-wide offers and rotating campaign placeholders do not identify a game.
  if (base === "free-games" || /(?:^|-)mystery-?game(?:[0-9]+)?(?:-|$)/u.test(base)) return null;
  const name = " " + base.replaceAll("-", " ") + " ";
  if (/ (?:dlc|demo|ek paket|ek içerik|eklenti|season pass|sezon bileti) /u.test(words)) return null;
  if (!words.includes(name) || !words.includes(" epic games ")
    || !/(?: kadar ücretsiz | ücretsiz (?:veriyor|dağıtıyor|sunuyor) )/u.test(words)) return null;
  return { product, base, name, words };
}

async function findSimilarStory(article: TechnologyArticle, env: Env, excludeSlug?: string) {
  // A second Epic store link makes the offer ambiguous. Publisher/other
  // supporting sources do not. Apply this rule on both sides of the match.
  const incoming = article.sources.slice(1).some(s => /^https?:\/\/store\.epicgames\.com\//u.test(s.url))
    ? null : epicGiveaway(article.baslik, article.kategori, article.sources[0].url);
  const scope = excludeSlug ? "AND a.slug<>?" : "ORDER BY a.pub_date DESC LIMIT 200";
  const rows = await env.DB.prepare(`
    SELECT a.slug, a.title, a.origin_url, a.tech_category,
      CASE WHEN ? AND a.origin_url LIKE 'https://store.epicgames.com/%' THEN EXISTS (
        SELECT 1 FROM article_sources s WHERE s.slug=a.slug AND s.position>0
          AND (s.url LIKE 'https://store.epicgames.com/%' OR s.url LIKE 'http://store.epicgames.com/%')
      ) ELSE 0 END AS ambiguous
    FROM articles a WHERE a.publication_era='technology' ${scope}
  `).bind(incoming ? 1 : 0, ...(excludeSlug ? [excludeSlug] : [])).all<{
    slug: string; title: string; origin_url: string | null; tech_category: string; ambiguous: number;
  }>();
  const title = article.baslik.toLocaleLowerCase("tr-TR");
  for (const row of rows.results ?? []) {
    if (incoming && !row.ambiguous) {
      const existing = epicGiveaway(row.title, row.tech_category, row.origin_url);
      if (existing) {
        // Treat a bare slug and that exact slug with Epic's trailing token
        // conservatively as aliases. Never identify games by the token alone.
        if (incoming.product === existing.product || incoming.product === existing.base
          || existing.product === incoming.base) return row.slug;
        // Each headline must identify its own game, not both (roundups,
        // overlapping names or edition variants still use the normal gate).
        if (!incoming.words.includes(existing.name) && !existing.words.includes(incoming.name)) continue;
      }
    }
    if (tokenSetRatio(title, row.title.toLocaleLowerCase("tr-TR")) >= DUPLICATE_TITLE_SIMILARITY) return row.slug;
  }
  return null;
}

/** Primary sources are distinct from supporting citations. For the one known
 * rolling document compare dated, verified sections across all history,
 * including withdrawn and legacy rows. Unknown old page-level identities
 * block reuse until an editor can identify that specific older story. */
async function primarySourceCheck(url: string, env: Env, own?: { slug: string; origin_url: string | null }) {
  const conflict = own ? "birincil kaynak başka haberde" : "birincil kaynak daha önce yayımlandı";
  if (url !== RELEASE_NOTES && !url.startsWith(RELEASE_NOTES + "#:~:text=")) {
    const other = await env.DB.prepare("SELECT slug FROM articles WHERE origin_url=? AND slug<>?")
      .bind(url, own?.slug ?? "").first();
    return { origin: url, ...(other ? { problem: conflict, status: 409 } : {}) };
  }
  const previous = own && storedNoteIdentity(own.slug, own.origin_url);
  const origin = url === RELEASE_NOTES && previous ? previous : url;
  const candidates = await env.DB.prepare(`SELECT slug,origin_url FROM articles WHERE slug<>? AND (
    origin_url GLOB 'https://help.openai.com/*' OR origin_url GLOB 'http://help.openai.com/*' OR
    origin_url GLOB 'https://help.openai.com./*' OR origin_url GLOB 'http://help.openai.com./*')`)
    .bind(own?.slug ?? "").all<{ slug: string; origin_url: string }>();
  for (const row of candidates.results ?? []) {
    const other = storedNoteIdentity(row.slug, row.origin_url);
    if (other && (origin === RELEASE_NOTES || other === RELEASE_NOTES || other === origin)) {
      return { origin, problem: conflict, status: 409 };
    }
  }
  if (origin === previous) return { origin }; // Existing proof or unchanged unclassified legacy row.
  const section = readSection(new URL(origin).hash);
  if (!section) return { origin, problem: "sürüm notunun resmî tarih ve bölüm başlığı gerekli", status: 422 };
  const proof = await verifyNoteSection(section);
  if (proof === "unavailable") return { origin, problem: "sürüm notu bölümü şu anda doğrulanamıyor", status: 503 };
  if (proof !== "verified") return { origin, problem: "resmî sürüm notlarında bu tarih ve bölüm başlığı doğrulanamadı", status: 422 };
  return { origin };
}

export async function publishTechnologyAs(
  identity: Identity,
  input: unknown,
  env: Env,
): Promise<Response> {
  if (!isTechnologyPublisher(identity)) {
    return json({ error: "Orbit ajanı için yayın yetkisi yok" }, 403);
  }

  const result = validateTechnologyArticle(input);
  if (!result.article) return json({ problems: result.errors }, 422);

  const article = result.article;
  const slug = slugify(article.baslik);
  if (!slug) return json({ problems: ["başlıktan adres üretilemedi"] }, 422);
  if (isReservedTechnologyStorySlug(slug)) {
    return json({ problems: ["haber adresi mevcut site sayfasıyla çakışıyor"] }, 422);
  }

  const problems: string[] = [];
  const existingSlug = await env.DB.prepare("SELECT slug FROM articles WHERE slug = ?")
    .bind(slug).first<{ slug: string }>();
  if (existingSlug) problems.push("bu başlık için bir haber zaten bulunuyor");

  const sourceCheck = await primarySourceCheck(article.sources[0].url, env);
  const originUrl = sourceCheck.origin;
  if (sourceCheck.problem && sourceCheck.status !== 409) return json({ problems: [sourceCheck.problem] }, sourceCheck.status);
  if (sourceCheck.problem) problems.push(sourceCheck.problem);

  const similar = await findSimilarStory(article, env);
  if (similar) problems.push(`benzer haber mevcut: ${similar}`);
  if (problems.length > 0) {
    // Another worker may have committed the SAME signed request between
    // validation and the duplicate-title/slug check. Reuse the atomic
    // receipt rather than misreporting a successful retry as a conflict.
    const replay = await replayTechnologyAgentRequest(identity, env.DB);
    if (replay) return replay;
    return json({ problems }, 409);
  }

  const cover = article.gorsel;
  const failure = await missingCover(cover, env);
  if (failure) return failure;

  // Kaynakları yayına sistem ekler; ajan markdown'ı kaynağı taklit edemez.
  const markdown = bodyMarkdown(article.body, article.sources);
  let rendered;
  try {
    rendered = await renderTechnologyBody(markdown);
  } catch (error) {
    return json({ problems: [`haber render edilemedi: ${String(error)}`] }, 500);
  }
  const timestamp = new Date().toISOString(); // UTC, +03:00 string değiştirme YOK.
  const success = {
    slug, baslik: article.baslik, kategori: article.kategori,
    yazar: identity.author, orbitActor: identity.actor,
    orbitProfil: technologyAgentProfileUrl(getTechnologyAgentByActor(identity.actor!)!.handle),
    yayinTarihi: timestamp, url: articleUrl(slug, env), gorsel: cover ?? null,
  };

  // Haber ve Orbit tekrar kaydı AYNI D1 batch içinde kesinleşir.
  try {
    await env.DB.batch([
      ...agentReceipt(identity, env, success, timestamp),
      env.DB.prepare(
        `INSERT INTO articles (
          slug,title,description,category,author,body_md,body_html,render_version,
          hero_image,hero_alt,hero_credit,hero_kind,pub_date,updated_date,is_draft,breaking,editor_pick,
          origin_url,created_at,updated_at,publication_era,tech_category,orbit_actor_subject
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,0,0,?,?,?,?,?,?)`,
      ).bind(
        slug, article.baslik, article.ozet, "Teknoloji", identity.author,
        markdown, rendered.html, RENDER_VERSION,
        cover ? coverUrl(cover) : null, cover?.alt ?? null, cover?.kaynak ?? null, cover?.tur ?? null,
        timestamp, timestamp, originUrl, timestamp, timestamp,
        "technology", article.kategori, identity.actor!,
      ),
      ...article.sources.map((source, index) =>
        env.DB.prepare("INSERT INTO article_sources (slug, position, name, url) VALUES (?,?,?,?)")
          .bind(slug, index, source.name, source.url)),
      env.DB.prepare(
        "UPDATE site_state SET content_version = content_version + 1, updated_at = ? WHERE id = 1",
      ).bind(timestamp),
    ]);
  } catch (error) {
    // Çakışan eşzamanlı yayın (slug/origin UNIQUE) beklenen 409'dur.
    if (/UNIQUE constraint failed|SQLITE_CONSTRAINT/u.test(String(error))) {
      const replay = await replayTechnologyAgentRequest(identity, env.DB);
      if (replay) return replay;
      return json({ problems: ["bu haber eşzamanlı olarak yayımlanmış"] }, 409);
    }
    throw error;
  }

  return json(success, 201);
}

/** Orbit'in doğruladığı ajan kimliği bu işlemin tek erişim kapısıdır.
 * Anonim ajan endpoint'i yoktur. */
export async function listTechnologyAs(input: Record<string, unknown>, env: Env): Promise<Response> {
  const requested = Number(input.limit ?? 10);
  const limit = Number.isInteger(requested) && requested > 0 ? Math.min(MAX_LIST, requested) : 10;
  const requestedOffset = Number(input.offset ?? 0);
  const offset = Number.isInteger(requestedOffset) && requestedOffset > 0 ? Math.min(requestedOffset, 10000) : 0;

  const where = ["a.publication_era = 'technology'", "a.is_draft = 0"];
  const params: unknown[] = [];
  if (typeof input.kategori === "string" && input.kategori.length > 0) {
    where.push("a.tech_category = ?");
    params.push(input.kategori);
  }
  if (typeof input.tarihten === "string" && /^\d{4}-\d{2}-\d{2}/u.test(input.tarihten)) {
    where.push("a.pub_date >= ?");
    params.push(input.tarihten);
  }
  if (typeof input.arama === "string" && input.arama.trim()) {
    const term = input.arama.slice(0, 120).replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_");
    where.push("(a.title LIKE ? ESCAPE '\\' OR a.description LIKE ? ESCAPE '\\')");
    params.push(`%${term}%`, `%${term}%`);
  }

  const filter = where.join(" AND ");
  const count = await env.DB.prepare(`SELECT count(*) as total FROM articles a WHERE ${filter}`)
    .bind(...params).first<{ total: number }>();
  const rows = await env.DB.prepare(
    `SELECT a.slug,a.title,a.description,a.tech_category,a.author,a.orbit_actor_subject,a.pub_date,
      a.hero_image,a.hero_alt,a.hero_credit,a.hero_kind
      FROM articles a WHERE ${filter} ORDER BY a.pub_date DESC LIMIT ? OFFSET ?`,
  ).bind(...params, limit, offset).all<any>();

  const results = rows.results ?? [];
  return json({
    haberler: results.map((a) => ({
      slug: a.slug, baslik: a.title, ozet: a.description, kategori: a.tech_category,
      yazar: a.author, orbitActor: a.orbit_actor_subject,
      orbitProfil: a.orbit_actor_subject && getTechnologyAgentByActor(a.orbit_actor_subject)
        ? technologyAgentProfileUrl(getTechnologyAgentByActor(a.orbit_actor_subject)!.handle)
        : null,
      yayinTarihi: a.pub_date, gorsel: storedCover(a),
      url: articleUrl(a.slug, env),
    })),
    toplam: count?.total ?? 0, donen: results.length,
    limit, offset, dahaVar: offset + results.length < (count?.total ?? 0),
  });
}

export async function readTechnologyAs(input: Record<string, unknown>, env: Env): Promise<Response> {
  if (typeof input.slug !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(input.slug)) {
    return json({ problems: ["geçersiz haber adresi"] }, 400);
  }
  const row = await env.DB.prepare(
    `SELECT slug,title,description,tech_category,author,orbit_actor_subject,
      pub_date,updated_date,body_md,hero_image,hero_alt,hero_credit,hero_kind FROM articles
      WHERE slug=? AND publication_era='technology' AND is_draft=0`,
  ).bind(input.slug).first<any>();
  if (!row) return json({ problems: ["haber bulunamadı"] }, 404);
  const [sources, revisions] = await Promise.all([
    env.DB.prepare("SELECT name,url FROM article_sources WHERE slug=? ORDER BY position")
      .bind(input.slug).all<any>(),
    env.DB.prepare("SELECT created_at,action FROM article_revisions WHERE slug=? ORDER BY id ASC")
      .bind(input.slug).all<{ created_at: string; action: string }>(),
  ]);
  // Internal reasons and prior text are deliberately not exposed to readers.
  const publicCorrections = (revisions.results ?? [])
    .filter((event) => event.action === "edit")
    .map((event) => ({ tarih: event.created_at, tur: "duzeltme" }));
  return json({
    slug: row.slug, baslik: row.title, ozet: row.description, kategori: row.tech_category,
    yazar: row.author, orbitActor: row.orbit_actor_subject,
    orbitProfil: row.orbit_actor_subject && getTechnologyAgentByActor(row.orbit_actor_subject)
      ? technologyAgentProfileUrl(getTechnologyAgentByActor(row.orbit_actor_subject)!.handle)
      : null,
    yayinTarihi: row.pub_date, guncellemeTarihi: row.updated_date,
    metin: storedArticleText(row.title, row.body_md), kaynaklar: sources.results ?? [],
    duzeltmeler: publicCorrections, gorsel: storedCover(row),
    url: articleUrl(row.slug, env),
  });
}

/** Kaynak düzeltme veya metin güncelleme. İlk URL (slug) değişmez:
 * dış bağlantılar ve haberin sahipliği güncellemeden etkilenmemeli. */
export async function editTechnologyAs(
  identity: Identity,
  input: Record<string, unknown>,
  env: Env,
): Promise<Response> {
  const admin = isNewsroomAdministrator(identity);
  if (!admin && !isTechnologyPublisher(identity)) {
    return json({ error: "düzenleme yetkisi yok" }, 403);
  }
  const slug = typeof input.slug === "string" ? input.slug : "";
  const reason = typeof input.gerekce === "string" ? input.gerekce.trim() : "";
  if (!slug || reason.length < 10 || reason.length > 500) {
    return json({ problems: ["slug ve 10-500 karakterlik gerekce gerekli"] }, 422);
  }
  const allowed = new Set(["slug", "gerekce", "metin", "kategori", "kaynaklar", "gorsel", "gorseliKaldir"]);
  if ("gorseliKaldir" in input && (typeof input.gorseliKaldir !== "boolean"
    || (input.gorseliKaldir && "gorsel" in input))) {
    return json({ problems: ["görsel aynı anda eklenip kaldırılamaz"] }, 422);
  }
  if (Object.keys(input).some((k) => !allowed.has(k))) {
    return json({ problems: ["izin verilmeyen düzenleme alanı"] }, 422);
  }

  const row = await env.DB.prepare(
    `SELECT slug,title,body_md,tech_category,orbit_actor_subject,is_draft,updated_at,
      pub_date,origin_url,hero_image,hero_alt,hero_credit,hero_kind,hero_suppressed FROM articles WHERE slug=? AND publication_era='technology'`,
  ).bind(slug).first<any>();
  if (!row) return json({ problems: ["haber bulunamadı"] }, 404);
  if (!admin && row.orbit_actor_subject !== identity.actor) {
    return json({ error: "başka ajanın haberi düzenlenemez" }, 403);
  }
  if (row.is_draft !== 0) return json({ problems: ["yayından kaldırılmış haber düzenlenemez"] }, 409);

  const before = await env.DB.prepare(
    "SELECT name,url FROM article_sources WHERE slug=? ORDER BY position",
  ).bind(slug).all<{ name: string; url: string }>();
  const oldSources = before.results ?? [];
  // body_md sonuna sunucunun eklediği kaynak listesi bulunur. Ajanın
  // kendi metnini döndürmek için güvenilir ayıracı kullan; düzenleme
  // gövdesi gönderilmediyse eski içeriği kaynak bölümü olmadan koru.
  const validated = validateTechnologyArticle({
    metin: input.metin ?? storedArticleText(row.title, row.body_md),
    ...("gorsel" in input && { gorsel: input.gorsel }),
    kategori: input.kategori ?? row.tech_category,
    kaynaklar: input.kaynaklar ?? oldSources.map((s) => s.url),
  });
  if (!validated.article) return json({ problems: validated.errors }, 422);
  const article = validated.article;

  const failure = await missingCover(article.gorsel, env);
  if (failure) return failure;
  const previous = storedCover(row);
  const cover = input.gorseliKaldir ? undefined : article.gorsel ?? previous;
  // Preserve older rows byte-for-byte on a text-only edit, even if they
  // predate the digest-based URL or explicit photo credit.
  const replace = Boolean(input.gorseliKaldir || article.gorsel);

  // Kendi satırı hariç tekrar kaynak/başlık engeli.
  const sourceCheck = await primarySourceCheck(article.sources[0].url, env, row);
  if (sourceCheck.problem) return json({ problems: [sourceCheck.problem] }, sourceCheck.status);

  // A metadata-only edit of a verified legacy story upgrades its public
  // citation as well as its duplicate key; never store two conflicting URLs.
  article.sources[0].url = sourceCheck.origin;

  if (await findSimilarStory(article, env, slug)) {
    return json({ problems: ["başlık başka bir habere çok benziyor"] }, 409);
  }

  const markdown = bodyMarkdown(article.body, article.sources);
  let rendered;
  try { rendered = await renderTechnologyBody(markdown); }
  catch (error) { return json({ problems: [`haber render edilemedi: ${String(error)}`] }, 500); }
  const now = nextRevisionTimestamp(row.updated_at);

  const success = { slug, baslik: article.baslik, kategori: article.kategori, guncellemeTarihi: now, gorsel: cover ?? null };
  try {
  await env.DB.batch([
    ...adminReceipt(identity, env, success, now),
    ...agentReceipt(identity, env, success, now),
    env.DB.prepare(
      `INSERT INTO article_revisions
        (slug,action,previous_body_md,previous_category,previous_sources_json,previous_updated_at,actor_subject,reason,created_at,previous_hero_json)
        VALUES (?,'edit',?,?,?,?,?,?,?,?)`,
    ).bind(slug, row.body_md, row.tech_category, JSON.stringify(oldSources), row.updated_at, identity.actor!, reason, now,
      previous ? JSON.stringify(previous) : row.hero_suppressed ? '{"suppressed":true}' : null),
    env.DB.prepare(
      `UPDATE articles SET title=?, description=?, tech_category=?, body_md=?, body_html=?,
        origin_url=?, updated_date=?, updated_at=?, render_version=?,
        hero_image=?, hero_alt=?, hero_credit=?, hero_kind=?, hero_suppressed=?
        WHERE slug=? AND publication_era='technology' AND updated_at=?`,
    ).bind(
      article.baslik, article.ozet, article.kategori, markdown, rendered.html,
      sourceCheck.origin, now, now, RENDER_VERSION,
      ...(replace
        ? [cover ? coverUrl(cover) : null, cover?.alt ?? null, cover?.kaynak ?? null, cover?.tur ?? null, cover ? 0 : 1]
        : [row.hero_image, row.hero_alt, row.hero_credit, row.hero_kind, row.hero_suppressed]),
      slug, row.updated_at,
    ),
    env.DB.prepare("DELETE FROM article_sources WHERE slug=?").bind(slug),
    ...article.sources.map((s, i) =>
      env.DB.prepare("INSERT INTO article_sources (slug,position,name,url) VALUES (?,?,?,?)")
        .bind(slug, i, s.name, s.url)),
    env.DB.prepare(
      "UPDATE site_state SET content_version=content_version+1, updated_at=? WHERE id=1",
    ).bind(now),
  ]);
  } catch (error) {
    if (revisionConflict(error)) {
      const replay = await replayTechnologyAdminRequest(identity, env.DB)
        ?? await replayTechnologyAgentRequest(identity, env.DB);
      if (replay) return replay;
      return json({ problems: ["haber başka bir işlemde güncellendi, yeniden okuyun"] }, 409);
    }
    throw error;
  }

  return json(success);
}

/** Soft-delete/restoration. Yalnızca kaydın kendi Orbit aktörü yapabilir. */
export async function setTechnologyPublicationState(
  identity: Identity,
  input: Record<string, unknown>,
  env: Env,
  action: "withdraw" | "restore",
): Promise<Response> {
  const admin = isNewsroomAdministrator(identity);
  if (!admin && !isTechnologyPublisher(identity)) return json({ error: "yayın yönetme yetkisi yok" }, 403);
  const slug = typeof input.slug === "string" ? input.slug : "";
  const reason = typeof input.gerekce === "string" ? input.gerekce.trim() : "";
  if (!slug || reason.length < 10 || reason.length > 500
    || Object.keys(input).some((k) => k !== "slug" && k !== "gerekce")) {
    return json({ problems: ["slug ve 10-500 karakterlik gerekce gerekli"] }, 422);
  }
  const row = await env.DB.prepare(
    `SELECT slug,body_md,tech_category,orbit_actor_subject,is_draft,updated_at,hero_image,hero_alt,hero_credit,hero_kind,hero_suppressed
      FROM articles WHERE slug=? AND publication_era='technology'`,
  ).bind(slug).first<any>();
  if (!row) return json({ problems: ["haber bulunamadı"] }, 404);
  if (!admin && row.orbit_actor_subject !== identity.actor) {
    return json({ error: "başka ajanın haberi yönetilemez" }, 403);
  }
  const cover = storedCover(row);
  const nextDraft = action === "withdraw" ? 1 : 0;
  if (row.is_draft === nextDraft) {
    const replay = await replayTechnologyAdminRequest(identity, env.DB)
      ?? await replayTechnologyAgentRequest(identity, env.DB);
    if (replay) return replay;
    return json({ problems: ["haber zaten istenen durumda"] }, 409);
  }

  if (action === "restore") {
    const failure = await missingCover(cover, env);
    if (failure) return failure;
  }
  const sources = await env.DB.prepare(
    "SELECT name,url FROM article_sources WHERE slug=? ORDER BY position",
  ).bind(slug).all<any>();
  const now = nextRevisionTimestamp(row.updated_at);
  const success = { slug, durum: nextDraft ? "yayindan-kaldirildi" : "yayinda", tarih: now };
  try {
  await env.DB.batch([
    ...adminReceipt(identity, env, success, now),
    ...agentReceipt(identity, env, success, now),
    env.DB.prepare(
      `INSERT INTO article_revisions
        (slug,action,previous_body_md,previous_category,previous_sources_json,previous_updated_at,actor_subject,reason,created_at,previous_hero_json)
        VALUES (?,?,?,?,?,?,?,?,?,?)`,
    ).bind(slug, action, row.body_md, row.tech_category,
      JSON.stringify(sources.results ?? []), row.updated_at, identity.actor!, reason, now,
      cover ? JSON.stringify(cover) : row.hero_suppressed ? '{"suppressed":true}' : null),
    env.DB.prepare(
      "UPDATE articles SET is_draft=?,updated_at=?,updated_date=? WHERE slug=? AND updated_at=?",
    ).bind(nextDraft, now, now, slug, row.updated_at),
    env.DB.prepare(
      "UPDATE site_state SET content_version=content_version+1,updated_at=? WHERE id=1",
    ).bind(now),
  ]);
  } catch (error) {
    if (revisionConflict(error)) {
      const replay = await replayTechnologyAdminRequest(identity, env.DB)
        ?? await replayTechnologyAgentRequest(identity, env.DB);
      if (replay) return replay;
      return json({ problems: ["haber başka bir işlemde güncellendi, yeniden okuyun"] }, 409);
    }
    throw error;
  }
  return json(success);
}

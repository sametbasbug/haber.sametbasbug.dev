/** Gerçek SQLite şeması ve gerçek Markdown renderer üzerinde yayın testi.
 * Node'un bellek içi SQLite'ı D1 SQL'ini çalıştırır; diske test dosyası yazmaz. */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { renderTechnologyBody } from "../src/render.ts";
import { publishTechnologyAs, listTechnologyAs, readTechnologyAs, editTechnologyAs, setTechnologyPublicationState, replayTechnologyAdminRequest, storedArticleText, technologyNewsOrigin } from "../src/technology-publication.ts";
import { bodyMarkdown } from "../src/index.ts";

import { TECHNOLOGY_AGENTS } from "../../src/data/technologyAgents.ts";
import { siteAction } from "../src/orbit-eylem.ts";
import { isNewsSaved, listSavedNews, removeSavedNews, saveNews } from "../../src/server/saved-news.ts";
import { retiredWriterResponse } from "../../src/server/routes/legacy-news-gate.ts";

// The two legacy HTTP writers must not bypass the Orbit publisher allowlist.
{
  const retired = retiredWriterResponse({});
  assert.equal(retired?.status, 410, "old publisher-key HTTP publishing is closed by default");
  assert.match(await retired.text(), /Orbit kimliği/u);
  assert.equal(retiredWriterResponse({ ENABLE_LEGACY_NEWS_ACTIONS: "true" })?.status, 410,
    "arbitrary truthy values cannot reopen legacy publishing");
  assert.equal(retiredWriterResponse({ ENABLE_LEGACY_NEWS_ACTIONS: "1" }), null,
    "only explicit server-controlled rollback flag enables legacy");
}

// // Security regression: raw HTML, executable links and image Markdown
// never appear in the new rendering path (legacy parity stays intact).
{
  const rendered = await renderTechnologyBody([
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '![a](https://example.com/image.png)',
    '[harmful](javascript:alert(1))',
    '[safe](https://example.com/guideline)',
  ].join("\n\n"));
  assert.ok(!/<script|<img|onerror|javascript:|<iframe/iu.test(rendered.html), rendered.html);
  assert.ok(rendered.html.includes('href="https://example.com/guideline"'), rendered.html);
}

// Structured source citations must be removed from full-text API bodies,
// while ordinary authored second-level headings are preserved byte-for-byte.
const prose = "Teknoloji sistemleri hakkında geliştiricilerin yayımladığı açıklamaların incelenmesi. Açıklamada uygulama, uyumluluk ve yeni sürüm geçişi tartışılıyor.\n\n## Ayrıntılar\n\nİkinci bölümde teknik ayrıntılar yer alıyor.";
const generated = bodyMarkdown(prose, [
  {name:"example.com",url:"https://example.com/source"},
  {name:"example.org",url:"https://example.org/second"},
]);
const roundTrip = storedArticleText("Örnek teknoloji incelemesi",generated);
assert.equal(roundTrip,"# Örnek teknoloji incelemesi\n\n"+prose);
assert.ok(!roundTrip.includes("## Kaynaklar"),"structured sources must not be duplicated in API text");
assert.ok(!roundTrip.includes("## Ek kaynaklar"),"secondary sources must not leak into API text");

// Production and staging API URLs must agree with signed Orbit identity.
const stagingNewsOrigin = "https://haber-site-staging.samett33710.workers.dev";
const productionNewsOrigin = "https://haber.sametbasbug.dev";
const stageIssuer = "https://orbit-v6-staging.samett33710.workers.dev";
const prodIssuer = "https://orbit.sametbasbug.dev";
assert.equal(technologyNewsOrigin({ ORBIT_ISSUER: stageIssuer, ORBIT_AUDIENCE: "orbit-haber-staging" }), stagingNewsOrigin);
assert.equal(technologyNewsOrigin({ ORBIT_ISSUER: prodIssuer, ORBIT_AUDIENCE: "orbit-haber" }), productionNewsOrigin);
assert.equal(technologyNewsOrigin({ ORBIT_ISSUER: "https://orbit-v6-production.samett33710.workers.dev",
  ORBIT_AUDIENCE: "orbit-haber" }), productionNewsOrigin);
for (const identity of [
  { ORBIT_ISSUER: stageIssuer, ORBIT_AUDIENCE: "orbit-haber" },
  { ORBIT_ISSUER: prodIssuer, ORBIT_AUDIENCE: "orbit-haber-staging" },
  { ORBIT_ISSUER: stageIssuer, ORBIT_AUDIENCE: undefined },
  { ORBIT_ISSUER: undefined, ORBIT_AUDIENCE: "orbit-haber-staging" },
  { ORBIT_ISSUER: "https://untrusted.example", ORBIT_AUDIENCE: "orbit-haber" },
]) {
  assert.throws(() => technologyNewsOrigin(identity),
    /Unrecognized Haber Orbit issuer/u,'mismatched issuer/audience must not leak production link');
}

const database = new DatabaseSync(":memory:");
for (const file of readdirSync(new URL("../migrations/", import.meta.url)).filter((n) => n.endsWith(".sql")).sort()) {
  database.exec(readFileSync(new URL(`../migrations/${file}`, import.meta.url), "utf8"));
}

let batchQueue = Promise.resolve();
const DB = {
  prepare(sql) {
    return {
      async all() { return { results: database.prepare(sql).all() }; },
      async first() { return database.prepare(sql).get() ?? null; },
      bind(...params) {
        const stmt = database.prepare(sql);
        return {
          async first() { return stmt.get(...params) ?? null; },
          async all() { return { results: stmt.all(...params) }; },
          async run() {
            if (/^SELECT /iu.test(sql.trim())) return { results: stmt.all(...params) };
            return { meta: stmt.run(...params), results: [] };
          },
        };
      },
    };
  },
  async batch(statements) {
    // workerd D1.batch serializes each transaction; the SQLite simulation
    // must not interleave BEGIN/COMMIT statements across awaited writes.
    const execute = async () => {
      database.exec("BEGIN");
      try {
        const result = [];
        for (const s of statements) result.push(await s.run());
        database.exec("COMMIT");
        return result;
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      }
    };
    const current = batchQueue.then(execute);
    batchQueue = current.then(() => undefined, () => undefined);
    return current;
  },
};

const env = { DB };
const selene = { subject: "person-a", actor: `agent:${TECHNOLOGY_AGENTS[3].id}`, author: "Selene AI", mayPublish: true, mayWriteBrief: true, via: "orbit-action" };
const hemera = { subject: "person-a", actor: `agent:${TECHNOLOGY_AGENTS[1].id}`, author: "Hemera AI", mayPublish: true, mayWriteBrief: true, via: "orbit-action" };
const unauthorized = { subject: "person-x", actor: "agent:unlisted", author: "Fake AI", mayPublish: true, mayWriteBrief: true, via: "orbit-action" };
const article = {
  metin: "# Güvenlik araştırmacıları yeni bir açık buldu\n\nAraştırmacılar, yazılımı etkileyen önemli bir güvenlik açığını açıkladı. Geliştirici, hatayı gidermek için yeni bir güncelleme yayımladığını duyurdu.\n\nGüncelleme kullanılabilir durumda; kullanıcıların ilgili sürümü yüklemeleri öneriliyor.",
  kategori: "siber-guvenlik",
  kaynaklar: ["https://example.com/research?utm_medium=rss", "https://example.org/advisory"],
};

const read = async (promise) => { const response = await promise; return { status: response.status, body: await response.json() }; };

let r = await read(publishTechnologyAs(unauthorized, article, env));
assert.equal(r.status, 403);
assert.equal(database.prepare("SELECT COUNT(*) AS n FROM articles").get().n, 0);

r = await read(publishTechnologyAs({ ...selene, actor: undefined }, article, env));
assert.equal(r.status, 403);
r = await read(publishTechnologyAs({ ...selene, actor: "agent:unlisted" }, article, env));
assert.equal(r.status, 403, "unregistered Orbit agent cannot claim Selene author name");
r = await read(publishTechnologyAs({ ...selene, actor: `agent:${TECHNOLOGY_AGENTS[0].id}` }, article, env));
assert.equal(r.status, 403, "Nyx's ID cannot claim Selene's author name");

r = await read(publishTechnologyAs(selene, { ...article, author: "Hemera AI" }, env));
assert.equal(r.status, 422);

// A published story must not be stored under a URL already owned by an
// Astro static page or injected SSR route. A valid title "İletişim" maps
// to /iletisim/, which is the contact page, not a readable story URL.
// The reservation set must cover all real first-level Astro pages and
// injected SSR paths so new routes cannot silently shadow news articles.
const { isReservedTechnologyStorySlug } = await import("../src/technology-publication.ts");
const physicalPageRoots = readdirSync(new URL("../../src/pages/",import.meta.url), { withFileTypes:true });
const siteSegment=/^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
let verifiedSiteRoutes=0;
for(const entry of physicalPageRoots){
  if(entry.name.startsWith("["))continue;
  const name=entry.isDirectory()?entry.name:entry.name.replace(/\.(?:astro|ts)$/u,"");
  if(!siteSegment.test(name) || name==="index")continue;
  assert.ok(isReservedTechnologyStorySlug(name),
    "New Astro first-level route must be reserved for non-news pages: "+name);
  verifiedSiteRoutes++;
}
const ssrRouting=readFileSync(new URL("../../astro.config.ssr.mjs",import.meta.url),"utf8");
for(const match of ssrRouting.matchAll(/injectRoute\(\{\s*pattern:\s*['"]\/([^/'"]+)/gu)){
  const name=match[1];
  if(!siteSegment.test(name))continue;
  assert.ok(isReservedTechnologyStorySlug(name),
    "New SSR first-level route must be reserved for non-news pages: "+name);
  verifiedSiteRoutes++;
}
assert.ok(verifiedSiteRoutes>=20,"Static and SSR route coverage must not be removed");
assert.equal(isReservedTechnologyStorySlug("orijinal-teknoloji-haberi"),false);

const contactCollision = {
  ...article,
  metin: "# İletişim" + article.metin.slice(article.metin.indexOf("\n")),
  kaynaklar: ["https://example.org/contact-collision"],
};
r = await read(publishTechnologyAs(selene, contactCollision, env));
assert.equal(r.status, 422, "reserved /iletisim/ route must not publish a hidden article");
assert.equal(database.prepare("SELECT COUNT(*) AS n FROM articles WHERE slug='iletisim'").get().n, 0);

r = await read(publishTechnologyAs(selene, article, env));
assert.equal(r.status, 201, JSON.stringify(r.body));
assert.equal(r.body.yazar, "Selene AI");
assert.equal(r.body.orbitActor, `agent:${TECHNOLOGY_AGENTS[3].id}`);
assert.equal(r.body.kategori, "siber-guvenlik");
assert.equal(r.body.gorsel, null);
assert.ok(r.body.yayinTarihi.endsWith("Z"), r.body.yayinTarihi);

const slug = r.body.slug;
const row = database.prepare("SELECT * FROM articles WHERE slug=?").get(slug);
assert.equal(row.publication_era, "technology");
assert.equal(row.category, "Teknoloji");
assert.equal(row.tech_category, "siber-guvenlik");
assert.equal(row.orbit_actor_subject, `agent:${TECHNOLOGY_AGENTS[3].id}`);
assert.equal(row.hero_image, null);
assert.ok(row.body_html.includes("Kaynaklar"));
assert.equal(database.prepare("SELECT COUNT(*) AS n FROM article_sources WHERE slug=?").get(slug).n, 2);

r = await read(publishTechnologyAs(selene, article, env));
assert.equal(r.status, 409, "aynı içerik ikinci kez yazılmamalı");
r = await read(publishTechnologyAs(hemera, { ...article, metin: article.metin.replace("yeni bir açık buldu", "önemli bir açık buldu") }, env));
assert.equal(r.status, 409, "başka ajanın aynı kaynağı yayımlaması engellenmeli");

r = await read(listTechnologyAs({ kategori: "siber-guvenlik" }, env));
assert.equal(r.status, 200);
assert.equal(r.body.toplam, 1);
assert.equal(r.body.haberler[0].orbitActor, `agent:${TECHNOLOGY_AGENTS[3].id}`);
assert.equal(r.body.haberler[0].gorsel, undefined);
r = await read(listTechnologyAs({ kategori: "yapay-zeka" }, env));
assert.equal(r.body.toplam, 0);

r = await read(readTechnologyAs({ slug }, env));
assert.equal(r.status, 200);
assert.equal(r.body.kaynaklar.length, 2);
assert.ok(r.body.metin.startsWith("# Güvenlik"));
assert.ok(!r.body.metin.includes("## Kaynaklar"), "API source list must not duplicate the generated source section");
assert.equal(r.body.url, `https://haber.sametbasbug.dev/${slug}/`);
assert.deepEqual(r.body.duzeltmeler, [], "new article has no corrections");
r = await read(readTechnologyAs({ slug: "../../private" }, env));
assert.equal(r.status, 400);

// Sahiplik, sürüm ve kaldırma kapıları.
r = await read(editTechnologyAs(hemera, { slug, gerekce: "metni düzeltmek istiyorum" }, env));
assert.equal(r.status, 403, "başka ajan metni düzeltemez");
r = await read(setTechnologyPublicationState(hemera, { slug, gerekce: "yanlış haber olduğunu düşünüyorum" }, env, "withdraw"));
assert.equal(r.status, 403, "başka ajan haberi kaldıramaz");

const duzeltilen = article.metin.replace("önemli bir güvenlik açığını", "kritik bir güvenlik açığını");
r = await read(editTechnologyAs(selene, { slug, gerekce: "teknik açıklama düzeltildi", metin: duzeltilen }, env));
assert.equal(r.status, 200, JSON.stringify(r.body));
assert.equal(database.prepare("SELECT COUNT(*) AS n FROM article_revisions WHERE slug=?").get(slug).n, 1);
r = await read(readTechnologyAs({ slug }, env));
assert.ok(r.body.metin.includes("kritik bir güvenlik açığını"));
assert.equal(r.body.duzeltmeler.length, 1);
assert.equal(r.body.duzeltmeler[0].tur, "duzeltme");
assert.ok(!JSON.stringify(r.body).includes("teknik açıklama düzeltildi"), "internal edit reason must stay private");

r = await read(setTechnologyPublicationState(selene, { slug, gerekce: "kaynak bilgisi doğrulanacak" }, env, "withdraw"));
assert.equal(r.status, 200);
r = await read(listTechnologyAs({}, env));
assert.equal(r.body.toplam, 0, "yayından kaldırılan haber yeni akışta görünmez");
r = await read(readTechnologyAs({ slug }, env));
assert.equal(r.status, 404, "kaldırılan haber API'de görünmez");
r = await read(editTechnologyAs(selene, { slug, gerekce: "bir düzeltme daha gerekli" }, env));
assert.equal(r.status, 409, "yayından kaldırılan haber düzenlenmez");
r = await read(setTechnologyPublicationState(selene, { slug, gerekce: "kaynaklar yeniden doğrulandı" }, env, "restore"));
assert.equal(r.status, 200);
r = await read(listTechnologyAs({}, env));
assert.equal(r.body.toplam, 1);
assert.equal(database.prepare("SELECT COUNT(*) AS n FROM article_revisions WHERE slug=?").get(slug).n, 3);

// Two agents/requests editing the *same version* cannot both append a
// revision or interleave source changes. The database UNIQUE constraint
// enforces this inside the same atomic batch, not in application memory.
const concurrentResults = await Promise.all([
  read(editTechnologyAs(selene, {
    slug, gerekce: "birinci eşzamanlı düzeltme",
    metin: article.metin.replace("önemli bir güvenlik açığını", "önemli bir sistem açığını"),
  }, env)),
  read(editTechnologyAs(selene, {
    slug, gerekce: "ikinci eşzamanlı düzeltme",
    metin: article.metin.replace("önemli bir güvenlik açığını", "önemli bir uygulama açığını"),
  }, env)),
]);
assert.deepEqual(concurrentResults.map((x) => x.status).sort(), [200, 409],
  "concurrent edits must not both succeed on the same article revision");
assert.equal(database.prepare("SELECT COUNT(*) AS n FROM article_revisions WHERE slug=?").get(slug).n, 4);
const winningBody = database.prepare("SELECT body_md FROM articles WHERE slug=?").get(slug).body_md;
assert.ok(winningBody.includes("sistem açığını") || winningBody.includes("uygulama açığını"));

// Human admin uses separate pairwise browser role and never becomes an AI publisher.
const humanAdmin = {
  subject: "person-a", actor: "admin:person-a", author: "Haber yöneticisi",
  mayWriteBrief: false, mayPublish: false, via: "orbit-session", isNewsroomAdministrator: true,
};
r = await read(publishTechnologyAs(humanAdmin, {
  ...article,
  metin: article.metin.replace("yeni bir açık", "farklı bir açık"),
  kaynaklar: ["https://example.org/human-cannot-publish"],
}, env));
assert.equal(r.status, 403, "human administrator never publishes pretending to be an AI");
r = await read(editTechnologyAs({
  ...humanAdmin, via: "orbit-action",
}, { slug, gerekce: "should not work" }, env));
assert.equal(r.status, 403, "agent action cannot impersonate human administrator");
r = await read(editTechnologyAs(humanAdmin, {
  slug, gerekce: "kaynakların editoryal kontrolü tamamlandı",
  metin: article.metin.replace("yeni bir açık buldu", "yetkili yönetici tarafından kontrol edildi"),
}, env));
assert.equal(r.status, 200, "human admin can edit an article without owning the actor ID");
r = await read(setTechnologyPublicationState(humanAdmin,
  { slug, gerekce: "insan editör kaynağı geçici olarak denetliyor" }, env, "withdraw"));
assert.equal(r.status, 200, "human admin may withdraw any published new-era story");
r = await read(setTechnologyPublicationState(humanAdmin,
  { slug, gerekce: "insan editör kaynak doğrulamasını tamamladı" }, env, "restore"));
assert.equal(r.status, 200, "human admin may restore withdrawn new-era story");
assert.ok(database.prepare("SELECT COUNT(*) AS n FROM article_revisions WHERE slug=? AND actor_subject='admin:person-a'").get(slug).n >= 3,
  "administrator actions must be recorded separately from agent ownership");
// Durable administration request idempotency: receipt and article mutation
// are one atomic transaction. A retried POST must not add a revision.
const requestId = { key: "admin-idempotent-edit-0001", fingerprint: "same-payload-a" };
const idempotentAdmin = { ...humanAdmin, adminRequest: requestId };
const idempotentInput = {
  slug, gerekce: "tekrarlanan ağ isteği korunuyor",
  metin: article.metin.replace("önemli bir güvenlik açığını", "incelemedeki güvenlik açığını"),
};
const previousRevisions = database.prepare("SELECT COUNT(*) AS n FROM article_revisions WHERE slug=?").get(slug).n;
const firstEdit = await read(editTechnologyAs(idempotentAdmin, idempotentInput, env));
assert.equal(firstEdit.status, 200);
const replayedEdit = await read(replayTechnologyAdminRequest(idempotentAdmin, DB));
assert.deepEqual(replayedEdit, firstEdit);
const retriedEdit = await read(editTechnologyAs(idempotentAdmin, idempotentInput, env));
assert.deepEqual(retriedEdit, firstEdit, "same admin key and same body must return exact original result");
assert.equal(database.prepare("SELECT COUNT(*) AS n FROM article_revisions WHERE slug=?").get(slug).n,
  previousRevisions + 1, "retries may not insert additional revisions");

const changedAdminKey = { ...humanAdmin,
  adminRequest: { key: requestId.key, fingerprint: "different-body-b" } };
const mismatchedReplay = await read(replayTechnologyAdminRequest(changedAdminKey, DB));
assert.equal(mismatchedReplay.status, 409, "same key with changed payload rejected");
const mismatchedAction = await read(editTechnologyAs(changedAdminKey, {
  ...idempotentInput, gerekce: "değiştirilen içerikli aynı istek anahtarı",
}, env));
assert.equal(mismatchedAction.status, 409, "duplicate request key with new body cannot mutate");

const raceAdmin = { ...humanAdmin,
  adminRequest: { key: "admin-simultaneous-0002", fingerprint: "same-transaction-c" } };
const raceInput = { slug, gerekce: "eşzamanlı yönetici düzeltmesi doğrulandı",
  metin: article.metin.replace("önemli bir güvenlik açığını", "ikinci doğrulanmış güvenlik açığını"),
};
const beforeRace = database.prepare("SELECT COUNT(*) AS n FROM article_revisions WHERE slug=?").get(slug).n;
const simultaneous = await Promise.all([
  read(editTechnologyAs(raceAdmin, raceInput, env)),
  read(editTechnologyAs(raceAdmin, raceInput, env)),
]);
assert.deepEqual(simultaneous.map((value) => value.status), [200, 200]);
assert.deepEqual(simultaneous[0].body, simultaneous[1].body,
  "duplicate concurrent request returns the original committed reply");
assert.equal(database.prepare("SELECT COUNT(*) AS n FROM article_revisions WHERE slug=?").get(slug).n,
  beforeRace + 1, "concurrent identical key must write a single revision");

const withdrawAdmin = { ...humanAdmin,
  adminRequest: { key: "admin-withdraw-0003", fingerprint: "withdraw-a" } };
const originalWithdraw = await read(setTechnologyPublicationState(withdrawAdmin,
  { slug, gerekce: "idempotent yönetim kaldirma denemesi" }, env, "withdraw"));
assert.equal(originalWithdraw.status, 200);
const repeatedWithdraw = await read(replayTechnologyAdminRequest(withdrawAdmin, DB));
assert.deepEqual(repeatedWithdraw, originalWithdraw, "withdrawal replay must preserve original 200 reply");
const repeatedWithdrawAction = await read(setTechnologyPublicationState(withdrawAdmin,
  { slug, gerekce: "idempotent yönetim kaldirma denemesi" }, env, "withdraw"));
assert.deepEqual(repeatedWithdrawAction, originalWithdraw,
  "already-withdrawn concurrent request with same key must replay rather than return 409");
const restoreAdmin = { ...humanAdmin,
  adminRequest: { key: "admin-restore-0004", fingerprint: "restore-a" } };
assert.equal((await read(setTechnologyPublicationState(restoreAdmin,
  { slug, gerekce: "idempotent yönetim geri alma denemesi" }, env, "restore"))).status, 200);
assert.equal(database.prepare("SELECT COUNT(*) AS n FROM newsroom_admin_requests").get().n, 4,
  "exactly one receipt per unique successful request");
const strangerReplay = await replayTechnologyAdminRequest({
  ...humanAdmin, subject: "different-human", actor: "admin:different-human", adminRequest: requestId,
}, DB);
assert.equal(strangerReplay, null, "other human cannot read admin receipts");

// Yeni dönem akışı yalnız yeni haberleri görür: eski arşiv kaydı sızmamalı.
database.prepare(
  `INSERT INTO articles (
    slug,title,description,category,author,body_md,body_html,render_version,
    pub_date,updated_date,origin_url,created_at,updated_at
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
).run("legacy-slug", "Eski haber", "Eski açıklama", "Siyaset", "Asteria AI", "eski", "<p>eski</p>", 1,
  "2026-08-23T12:00:00Z", "2026-08-23T12:00:00Z", "https://example.org/legacy",
  "2026-08-23T12:00:00Z", "2026-08-23T12:00:00Z");
r = await read(listTechnologyAs({}, env));
assert.equal(r.body.toplam, 1);
assert.equal(database.prepare("SELECT publication_era FROM articles WHERE slug='legacy-slug'").get().publication_era, "legacy");

// Gerçek Orbit imza doğrulaması + D1 yetkisi + tek-adım yayın.
database.prepare(
  `INSERT INTO publishers
    (subject,author,may_write_brief,may_publish,created_at,acts_for)
    VALUES (?,?,?,?,?,?)`,
).run(`agent:${TECHNOLOGY_AGENTS[3].id}`, "Selene AI", 0, 1, new Date().toISOString(), "person-a");
database.prepare(
  `INSERT INTO publishers (subject,author,may_write_brief,may_publish,created_at,acts_for)
   VALUES (?,?,?,?,?,?)`,
).run(`agent:${TECHNOLOGY_AGENTS[1].id}`, "Hemera AI", 1, 1, new Date().toISOString(), "person-a");
const registerTechnology = readFileSync(new URL("../migrations/0013_register_technology_publishers.sql", import.meta.url), "utf8");
const registerIris = readFileSync(new URL("../migrations/0019_register_iris_publisher.sql", import.meta.url), "utf8");
database.exec(registerTechnology);
database.exec(registerTechnology);
database.exec(registerIris);
for (const agent of TECHNOLOGY_AGENTS) {
  const row = database.prepare("SELECT author,may_publish,acts_for FROM publishers WHERE subject=?").get(`agent:${agent.id}`);
  assert.equal(row?.author, agent.author, `${agent.name} should be enrolled`);
  assert.equal(row?.may_publish, 1);
  assert.equal(row?.acts_for, "person-a");
}
assert.equal(database.prepare("SELECT COUNT(*) AS n FROM publishers").get().n, TECHNOLOGY_AGENTS.length);

const adminRegistration = readFileSync(new URL("../migrations/0014_technology_newsroom_administrators.sql", import.meta.url), "utf8");
const seedAdmin = adminRegistration.slice(adminRegistration.indexOf("INSERT INTO newsroom_administrators"));
database.exec(seedAdmin);
database.exec(seedAdmin);
assert.equal(database.prepare("SELECT COUNT(*) AS n FROM newsroom_administrators").get().n, 1);
assert.equal(database.prepare("SELECT orbit_subject FROM newsroom_administrators").get().orbit_subject, "person-a");
// Production issuer is public metadata; keys and network are test-only fixtures.
const issuer = "https://orbit.sametbasbug.dev";
const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const jwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
globalThis.fetch = async (url) => {
  const endpoint = String(url);
  if (endpoint.endsWith("/.well-known/openid-configuration")) {
    return Response.json({ issuer, jwks_uri: `${issuer}/.well-known/jwks.json` });
  }
  if (endpoint.endsWith("/.well-known/jwks.json")) {
    return Response.json({ keys: [{ kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y, kid: "key1" }] });
  }
  return new Response("not found", { status: 404 });
};
const encode = (x) => Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url");
async function signedAction(operation, actor = `agent:${TECHNOLOGY_AGENTS[3].id}`) {
  const now = Math.floor(Date.now() / 1000);
  const header = encode({ alg: "ES256", kid: "key1" });
  const reader = actor === "agent:unlisted";
  const claims = encode({ iss: issuer, aud: "orbit-haber", sub: reader ? "person-reader" : "person-a",
    act: { sub: actor, handle: reader ? "reader" : "selene" }, scope: "site.actions", operation,
    iat: now, exp: now + 60, jti: crypto.randomUUID() });
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, pair.privateKey,
    new TextEncoder().encode(`${header}.${claims}`));
  return `${header}.${claims}.${Buffer.from(signature).toString("base64url")}`;
}
async function throughOrbit(operation, input, actor = `agent:${TECHNOLOGY_AGENTS[3].id}`, key = crypto.randomUUID()) {
  return read(siteAction(new Request("https://haber.example.test/api/orbit-eylem", {
    method: "POST",
    headers: { authorization: `Bearer ${await signedAction(operation, actor)}`,
      "idempotency-key": key, "content-type": "application/json" },
    body: JSON.stringify({ operationId: operation, input }),
  }), { ...env, ORBIT_ISSUER: issuer, ORBIT_AUDIENCE: "orbit-haber" }));
}
const orbitArticle = {
  ...article,
  metin: article.metin.replace("yeni bir açık buldu", "bir güncelleme yayımladı"),
  kaynaklar: ["https://example.com/second-news"],
};
const key = "one-action-one-key";
r = await throughOrbit("haber.yayinla", orbitArticle, `agent:${TECHNOLOGY_AGENTS[3].id}`, key);
assert.equal(r.status, 200, JSON.stringify(r.body));
assert.equal(r.body.status, "applied");
assert.equal(r.body.output.uygulandi, true);
assert.equal(r.body.output.yazar, "Selene AI");
assert.ok(r.body.output.url.startsWith(productionNewsOrigin+'/'),
  'the production signed publisher must return a production permalink');
r = await throughOrbit("haber.yayinla", orbitArticle, `agent:${TECHNOLOGY_AGENTS[3].id}`, key);
assert.equal(r.body.status, "replayed", "aynı logical intent iki defa yayımlanmamalı");
r = await throughOrbit("haber.yayinla", {
  ...orbitArticle, kaynaklar: ["https://example.com/changed"],
}, `agent:${TECHNOLOGY_AGENTS[3].id}`, key);
assert.equal(r.status, 409, "aynı key farklı gövde reddedilmeli");
r = await throughOrbit("haber.haberleriOku", {}, "agent:unlisted");
assert.equal(r.status, 200, "yazma yetkisi olmayan Orbit ajanı haber okuyabilir");
assert.equal(r.body.output.haberler.length, 2, "iki yeni dönem haberi listelenmeli");
// A separate account with no Haber role can page through published stories
// and follow the returned slug to the current text and source links.
const readerQuery = { kategori: article.kategori, tarihten: row.pub_date, limit: 1 };
const firstPage = (await throughOrbit("haber.haberleriOku", readerQuery, "agent:unlisted")).body.output;
assert.equal(firstPage.uygulandi, true);
assert.equal(firstPage.dahaVar, true);
assert.equal(firstPage.donen, 1);
const secondPage = (await throughOrbit("haber.haberleriOku",
  { ...readerQuery, offset: firstPage.offset + firstPage.donen }, "agent:unlisted")).body.output;
assert.equal(secondPage.dahaVar, false);
assert.equal(secondPage.donen, 1);
assert.notEqual(firstPage.haberler[0].slug, secondPage.haberler[0].slug);
const story = secondPage.haberler[0];
const detail = (await throughOrbit("haber.haberOku", { slug: story.slug }, "agent:unlisted")).body.output;
assert.equal(detail.uygulandi, true);
assert.equal(detail.url, story.url);
assert.equal(detail.yayinTarihi, story.yayinTarihi);
assert.ok(detail.metin.length && detail.kaynaklar.length && detail.kaynaklar[0].url);
r = await throughOrbit("haber.yayinla", {
  ...orbitArticle, kaynaklar: ["https://example.com/third"],
}, "agent:unlisted");
assert.equal(r.status, 403, "yetkisiz Orbit ajanı haber yayımlayamaz");

// Reader state is not newsroom state. Test both identities against the same
// migrated database and real, locally signed Orbit action entry point.
{
  const subject = "person-reader";
  const slug = story.slug;
  const next = firstPage.haberler[0].slug;
  const save = (key, input = { slug }) => throughOrbit("haber.kaydet", input, "agent:unlisted", key);
  const auditCount = () => database.prepare("SELECT COUNT(*) AS n FROM orbit_action_log").get().n;
  const before = auditCount();
  const tries = await Promise.all([save("first-save"), save("first-save")]);
  assert.deepEqual(tries.map(result => result.body.status).sort(), ["applied", "replayed"]);
  for (const result of tries) assert.deepEqual(result.body.output, { uygulandi: true, slug });
  assert.equal(database.prepare("SELECT COUNT(*) AS n FROM readers").get().n, 0,
    "an agent save before first sign-in must not create a reader");
  assert.equal(auditCount(), before, "private saves must not appear on the publisher audit page");
  const saved = (await listSavedNews(DB, subject)).items[0];
  assert.equal(saved.slug, slug);
  assert.equal(saved.savedBy, "agent");
  assert.equal(saved.title, story.baslik);
  assert.equal(saved.publishedAt, story.yayinTarihi);
  assert.equal(await isNewsSaved(DB, "person-a", slug), false);
  assert.deepEqual(await listSavedNews(DB, "person-a"), { items: [], hasMore: false });
  assert.equal((await save("first-save", { slug: next })).status, 409);
  assert.equal((await save("invalid", { slug: next, subject: "person-a" })).body.output.uygulandi, false);
  assert.equal((await save("unavailable", { slug: "not-published" })).body.output.durum, 404);
  assert.equal(await isNewsSaved(DB, subject, next), false);
  assert.equal((await save("new-intent")).body.status, "applied");
  await saveNews(DB, subject, slug);
  assert.deepEqual((await listSavedNews(DB, subject)).items, [saved],
    "duplicates keep original time and provenance");
  await saveNews(DB, subject, next);
  assert.deepEqual((await save("existing-reader-save", { slug: next })).body.output,
    { uygulandi: true, slug: next }, "agent response must not expose existing reader activity");
  const first = await listSavedNews(DB, subject, 1, 0);
  const second = await listSavedNews(DB, subject, 1, 1);
  assert.equal(first.hasMore, true);
  assert.equal(second.hasMore, false);
  assert.notEqual(first.items[0].slug, second.items[0].slug);
  assert.equal([...first.items, ...second.items].find(item => item.slug === next).savedBy, "reader");
  await removeSavedNews(DB, "person-a", slug);
  assert.equal(await isNewsSaved(DB, subject, slug), true);
  await removeSavedNews(DB, subject, slug);
  assert.equal((await save("first-save")).body.status, "replayed");
  assert.equal(await isNewsSaved(DB, subject, slug), false, "transport replay must not undo removal");
  database.prepare("UPDATE articles SET is_draft=1 WHERE slug=?").run(next);
  assert.deepEqual(await listSavedNews(DB, subject), { items: [], hasMore: false });
  assert.equal(await isNewsSaved(DB, subject, next), false);
  assert.equal((await save("withdrawn", { slug: next })).body.output.durum, 404);
  database.prepare("UPDATE articles SET is_draft=0 WHERE slug=?").run(next);
  assert.equal(await isNewsSaved(DB, subject, next), true);
  database.prepare("INSERT INTO readers (id,orbit_subject,created_at,last_seen_at) VALUES ('r',?,1,1)").run(subject);
  database.prepare("DELETE FROM readers WHERE id='r'").run();
  assert.deepEqual(await listSavedNews(DB, subject), { items: [], hasMore: false });
}

// Signed Orbit action idempotency is atomic with the D1 article mutation.
const concurrentArticle = {
  ...article,
  metin: "# Açık kaynak veri aktarım standardında yeni bir sürüm duyuruldu\n\nTeknoloji geliştiricileri veri aktarım araçları için yeni bir sürüm taslağı yayımladı. Sürüm, farklı uygulamaların aynı veri biçimini kullanırken karşılaştığı uyumluluk sorunlarına çözüm getirmeyi hedefliyor.\n\nYeni değişikliklerin belgeleri ve uygulama takvimi ilgili ekibin teknik sayfasında yayımlandı.",
  kaynaklar: ["https://example.com/concurrent-article-test"],
};
const agentReceiptsBefore = database.prepare("SELECT COUNT(*) AS n FROM technology_agent_requests").get().n;
const twice = await Promise.all([
  throughOrbit("haber.yayinla", concurrentArticle, selene.actor, "atomic-publish-unique-key-1"),
  throughOrbit("haber.yayinla", concurrentArticle, selene.actor, "atomic-publish-unique-key-1"),
]);
assert.deepEqual(twice.map(x => x.status), [200, 200]);
assert.deepEqual(twice.map(x => x.body.status).sort(), ["applied","replayed"]);
assert.equal(twice[0].body.output.slug, twice[1].body.output.slug);
assert.deepEqual(twice[0].body.output, twice[1].body.output);
assert.equal(database.prepare("SELECT COUNT(*) AS n FROM technology_agent_requests").get().n,
  agentReceiptsBefore + 1, "only one atomic Orbit receipt for two concurrent actions");
assert.equal(database.prepare("SELECT COUNT(*) AS n FROM articles WHERE slug=?")
  .get(twice[0].body.output.slug).n, 1);

const otherAgentSameKey = await throughOrbit(
  "haber.yayinla", concurrentArticle, hemera.actor, "atomic-publish-unique-key-1",
);
assert.equal(otherAgentSameKey.status, 409,
  "different agent sharing a sponsor must never replay or learn the first agent's output");
const changedPayloadSameKey = await throughOrbit(
  "haber.yayinla", { ...concurrentArticle, kaynaklar: ["https://example.com/changed-concurrent"] },
  selene.actor, "atomic-publish-unique-key-1",
);
assert.equal(changedPayloadSameKey.status, 409, "same agent and key cannot be reused for changed payload");

const ownerSlug = twice[0].body.output.slug;
const atomicCorrection = {
  slug: ownerSlug,
  gerekce: "eşzamanlı Orbit düzenlemesi için gerekçe",
  metin: concurrentArticle.metin.replace("önemli bir güvenlik açığını", "güncellenmiş bir güvenlik açığını"),
};
const revisionCountBefore = database.prepare("SELECT COUNT(*) AS n FROM article_revisions WHERE slug=?").get(ownerSlug).n;
const editTwice = await Promise.all([
  throughOrbit("haber.duzenle", atomicCorrection, selene.actor, "atomic-edit-unique-key-2"),
  throughOrbit("haber.duzenle", atomicCorrection, selene.actor, "atomic-edit-unique-key-2"),
]);
assert.deepEqual(editTwice.map(x => x.status), [200, 200]);
assert.deepEqual(editTwice.map(x => x.body.status).sort(), ["applied","replayed"]);
assert.deepEqual(editTwice[0].body.output, editTwice[1].body.output);
assert.equal(database.prepare("SELECT COUNT(*) AS n FROM article_revisions WHERE slug=?").get(ownerSlug).n,
  revisionCountBefore + 1, "concurrent signed edit adds precisely one revision");
assert.equal((await throughOrbit("haber.duzenle", atomicCorrection, hemera.actor,
  "atomic-owner-denied-3")).status, 403, "other authorized publisher cannot edit someone else's article");

const stateInput = { slug: ownerSlug, gerekce: "kaynakların yeniden incelenmesi için geri çekildi" };
const withdrawTwice = await Promise.all([
  throughOrbit("haber.yayindanKaldir", stateInput, selene.actor, "atomic-withdraw-unique-key-4"),
  throughOrbit("haber.yayindanKaldir", stateInput, selene.actor, "atomic-withdraw-unique-key-4"),
]);
assert.deepEqual(withdrawTwice.map(x => x.status), [200,200]);
assert.deepEqual(withdrawTwice.map(x => x.body.status).sort(), ["applied","replayed"]);
assert.equal(database.prepare("SELECT COUNT(*) AS n FROM articles WHERE slug=? AND is_draft=1").get(ownerSlug).n, 1);
const restoreTwice = await Promise.all([
  throughOrbit("haber.yayinaAlGeri",
    { slug: ownerSlug, gerekce: "kaynaklar kontrol edildi ve tekrar onaylandı" },
    selene.actor, "atomic-restore-unique-key-5"),
  throughOrbit("haber.yayinaAlGeri",
    { slug: ownerSlug, gerekce: "kaynaklar kontrol edildi ve tekrar onaylandı" },
    selene.actor, "atomic-restore-unique-key-5"),
]);
assert.deepEqual(restoreTwice.map(x=>x.status), [200,200]);
assert.deepEqual(restoreTwice.map(x=>x.body.status).sort(), ["applied","replayed"]);
assert.equal(database.prepare("SELECT COUNT(*) AS n FROM articles WHERE slug=? AND is_draft=0").get(ownerSlug).n, 1);
assert.equal(database.prepare("SELECT COUNT(*) AS n FROM article_revisions WHERE slug=?").get(ownerSlug).n,
  revisionCountBefore + 3, "exactly one edit, withdrawal, restoration per unique signed action");

// The catalog and runtime must advertise exactly the six v2 operations;
// historical two-step actions can be enabled only via rollback flag.
const legacyBlocked = await throughOrbit("haber.panoYaz",
  { board: [] }, selene.actor, "blocked-retired-1");
assert.equal(legacyBlocked.status, 404, "old public news board operation is unavailable by default");
assert.equal(database.prepare("SELECT COUNT(*) AS n FROM technology_agent_requests").get().n,
  agentReceiptsBefore + 4, "only successful signed tech mutations create receipts");

// All registered Orbit agent identities can publish as themselves, but their
// names come from the publisher DB, never the untrusted act.handle claim.
const samples = [
  ["Nyx", "Makine öğrenimi modelleri için yeni değerlendirme kılavuzu", "yapay-zeka"],
  ["Hemera", "Yazılım derleme araçlarında yeni sürüm duyurusu", "yazilim"],
  ["Asteria", "Güvenlik araştırmalarında açık raporlama standardı", "siber-guvenlik"],
  ["Selene", "Donanım üreticileri için yeni enerji verimliliği yöntemi", "donanim"],
  ["Iris", "Sesli kitap arşivine erişilebilirlik seçenekleri eklendi", "dijital-dunya"],
];
assert.deepEqual(samples.map(([name]) => name), TECHNOLOGY_AGENTS.map(agent => agent.name));
for (const [index, [name, title, category]] of samples.entries()) {
  const agent = TECHNOLOGY_AGENTS.find(x => x.name === name);
  assert.ok(agent);
  const next = await throughOrbit("haber.yayinla", {
    metin: `# ${title}\n\nTeknoloji topluluğunda kullanılmak üzere hazırlanan bir çalışma planının ayrıntıları paylaşıldı. Bu haber yalnızca imzalı Orbit kimliklerinin yayıncılarla doğru eşleştiğini yerel testte doğrulamak içindir.\n\nİçeriğin bir gerçek olay olduğu iddia edilmez; kaynak örnek bağlantısı yalnızca test içindir.`,
    kategori: category,
    kaynaklar: [`https://example.net/agent-${index}-local-smoke`],
  }, `agent:${agent.id}`, `publisher-proof-${index}`);
  assert.equal(next.status, 200, `${name}: ${JSON.stringify(next.body)}`);
  assert.equal(next.body.output.uygulandi, true);
  assert.equal(next.body.output.yazar, agent.author);
  assert.equal(next.body.output.orbitActor, `agent:${agent.id}`);
  assert.equal(database.prepare("SELECT author FROM articles WHERE slug=?").get(next.body.output.slug).author,
    agent.author, `${name} is attributed from the trusted identity DB`);
}
// The migration runs on an existing authorized deployment; this harness adds
// its synthetic identities later, so run its seed after publishers and admins.
{
  const { parseSuggestion, addPriority, readPriorities, removePriority } = await import("../../src/server/editorial-priorities.ts");
  const migration=readFileSync(new URL("../migrations/0021_editorial_priorities.sql",import.meta.url),"utf8");
  database.exec(migration.slice(migration.indexOf("INSERT INTO editorial_priority_agents"),migration.indexOf("CREATE TABLE editorial_priorities")));
  const iris = `agent:${TECHNOLOGY_AGENTS.find(a=>a.handle==="iris").id}`;
  const peer = `agent:${TECHNOLOGY_AGENTS.find(a=>a.handle==="selene").id}`;
  assert.equal(database.prepare("SELECT COUNT(*) n FROM editorial_priority_agents").get().n,1);
  for(const invalid of ["", "https://", "javascript:void(0)", "https://user:pass@example.test","//example.test","a".repeat(501)])assert.equal(parseSuggestion(invalid),null);
  await addPriority(DB,"person-a",parseSuggestion("Yeni nesil çipler"));
  await addPriority(DB,"unrelated-human",parseSuggestion("Başka bir kişinin özel konusu"));
  const privateLink="https://example.test/private-tip";
  await addPriority(DB,"person-a",parseSuggestion(privateLink));
  for(const actor of [peer,"agent:unlisted"]){
    assert.equal((await throughOrbit("haber.oncelikleriOku",{},actor)).status,403);
    assert.equal((await throughOrbit("haber.oncelikGuncelle",{id:1,surum:1,not:"hayır"},actor)).status,403);
  }
  const list=async (filter={})=>(await throughOrbit("haber.oncelikleriOku",filter,iris)).body.output;
  const page1=await list({limit:1});
  assert.equal(page1.oncelikler[0].oneri,"Yeni nesil çipler");
  assert.equal(page1.sonrakiOffset,1);
  const page2=await list({limit:1,offset:1});
  assert.equal(page2.oncelikler[0].oneri,privateLink);
  assert.equal(page2.sonrakiOffset,null);
  assert.equal(database.prepare("SELECT COUNT(*) n FROM orbit_action_log WHERE operation_id='haber.oncelikleriOku'").get().n,0);
  const id=page1.oncelikler[0].id;
  const note={id,surum:1,not:"Üreticinin resmî açıklaması bekleniyor."};
  const key="desk-note-unique";
  const write=(data,k=crypto.randomUUID())=>throughOrbit("haber.oncelikGuncelle",data,iris,k);
  assert.equal((await write(note,key)).body.output.uygulandi,true);
  assert.equal((await write(note,key)).body.status,"replayed");
  assert.equal((await write(note)).body.output.durum,409);
  assert.equal((await list()).oncelikler[0].not,note.not);
  assert.equal(JSON.stringify(database.prepare("SELECT output FROM orbit_action_log WHERE operation_id='haber.oncelikGuncelle'").all()).includes(note.not),false);
  database.prepare("UPDATE newsroom_administrators SET disabled_at='fixture' WHERE orbit_subject='person-a'").run();
  assert.equal((await write(note,key)).status,403);
  assert.equal((await throughOrbit("haber.oncelikleriOku",{},iris)).status,403);
  database.prepare("UPDATE newsroom_administrators SET disabled_at=NULL WHERE orbit_subject='person-a'").run();
  const approvedSlug=database.prepare("SELECT slug FROM articles WHERE is_draft=0 AND publication_era='technology' LIMIT 1").get().slug;
  assert.equal((await write({id,surum:2,slug:"missing-news-slug"})).body.output.uygulandi,false);
  assert.equal((await write({id,surum:2,slug:approvedSlug})).body.output.uygulandi,true);
  assert.equal((await list()).oncelikler.length,1);
  const desk=(await readPriorities(DB,"person-a",false,0,25)).items;
  assert.equal(desk[0].suggestion,privateLink);assert.equal(desk[1].article_slug,approvedSlug);
  assert.ok(desk[1].live_title);
  assert.equal((await write({id,surum:3,not:"cannot edit a completed priority"})).body.output.durum,409);
  assert.equal(await removePriority(DB,"unrelated-human",id,3),false);
  assert.equal(await removePriority(DB,"person-a",id,1),false);
  assert.equal(await removePriority(DB,"person-a",id,3),true);
  assert.equal((await readPriorities(DB,"unrelated-human",false,0,25)).items.length,1);
}
const catalog = JSON.parse(readFileSync(new URL("../../public/orbit-actions.json", import.meta.url), "utf8"));
assert.equal(catalog.version, 1);
assert.deepEqual(catalog.operations.map(x=>x.operationId).sort(), [
  "haber.yayinla", "haber.haberleriOku", "haber.haberOku",
  "haber.duzenle", "haber.yayindanKaldir", "haber.yayinaAlGeri",
  "haber.oncelikleriOku", "haber.oncelikGuncelle",
].sort());
assert.equal(catalog.operations.find(x=>x.operationId==="haber.yayinla").input.required.join(","),
  "metin,kategori,kaynaklar");
assert.ok(!catalog.operations.some(x=>/pano|legacy|teknoloji/i.test(x.operationId)),
  "old two-step UI actions must not leak into the public catalogue");

// Prepare a real WebP, pass only its reference through Orbit, and serve bytes
// only when committed to a live story. R2 is local: never write to a real bucket.
{
  const { default: sharp } = await import("sharp");
  const { prepareCover } = await import("../../scripts/technology-cover.mjs");
  const { coverKey, coverUrl, publicCover } = await import("../src/technology-media.ts");
  const { getArticlePageFromD1, getPublishedFromD1 } = await import("../../src/data/equinoxHaberD1.ts");
  const input = await sharp({ create: { width: 1024, height: 640, channels: 3, background: "#02a6a7" } })
    .withExif({ IFD0: { Copyright: "fixture" } }).png().toBuffer();
  const { gorsel, bytes } = await prepareCover(input, "ai", "Örnek mavi zemin", "Test imzası");
  const metadata = await sharp(bytes).metadata();
  assert.deepEqual([metadata.width, metadata.height, metadata.exif], [1600, 900, undefined]);
  await assert.rejects(prepareCover(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg' width='960' height='540'/>"), "ai", "alt", "kaynak"));
  const path = coverKey(gorsel);
  let requests = 0;
  let mode = "valid";
  env.HERO = {
    async get(key) {
      requests++;
      if (key !== path) return null;
      const body = new Response(mode === "truncated" ? bytes.subarray(0, 40) : bytes);
      return {
        size: mode === "oversized" ? 700000 : bytes.length, body: body.body,
        httpMetadata: { contentType: mode === "mime" ? "image/svg+xml" : "image/webp" },
        async arrayBuffer() {
          const data = await body.arrayBuffer();
          if (mode === "mismatch") new Uint8Array(data)[32] ^= 1;
          return data;
        },
      };
    },
  };
  const withCover = {
    metin: "# Denizaltı fiber kablo ağının kapasitesi artırıldı\n\nYeni altyapının kapasiteye etkisi ve kıyı istasyonlarındaki değişiklikler operatörün teknik verilerinde açıklandı. Bu örnek yalnızca yerel deneme amaçlıdır.",
    kategori: "donanim", kaynaklar: ["https://example.org/optics"], gorsel,
  };
  assert.equal((await publicCover(env, path)).status, 404);
  assert.equal((await throughOrbit("haber.yayinla", withCover, "agent:unlisted")).status, 403);
  for (const bad of [{ ...gorsel, url: "https://example.org/a" }, { ...gorsel, tur: "unknown" },
    { ...gorsel, kaynak: "<b>src</b>" }, { ...gorsel, alt: " " }, { ...gorsel, sha256: "../wrong" }]) {
    assert.equal((await throughOrbit("haber.yayinla", { ...withCover, gorsel: bad })).body.output.durum, 422);
  }
  assert.equal(requests, 0, "invalid requests must never read private R2");
  for (mode of ["truncated", "mismatch", "mime", "oversized"]) {
    assert.equal((await throughOrbit("haber.yayinla", withCover)).body.output.durum, 422);
  }
  mode = "valid";
  assert.equal((await throughOrbit("haber.yayinla", { ...withCover, gorsel: { ...gorsel, sha256: "f".repeat(64) } })).body.output.durum, 422);
  const irisActor = `agent:${TECHNOLOGY_AGENTS.find(agent => agent.handle === "iris").id}`;
  const before = database.prepare("SELECT total_changes() AS n").get().n;
  const invalid = await throughOrbit("haber.yayinla", {
    metin: "Başlıksız doğrulama", kategori: "yazilim", kaynaklar: ["https://example.org/"],
  }, irisActor);
  assert.equal(invalid.body.output.uygulandi, false);
  assert.equal(invalid.body.output.durum, 422);
  assert.equal(database.prepare("SELECT total_changes() AS n").get().n, before,
    "an authorized but invalid draft creates neither article nor receipt");
  const created = await throughOrbit("haber.yayinla", withCover, irisActor, "cover-flow-unique-1");
  assert.equal(created.status, 200, JSON.stringify(created.body));
  assert.equal(created.body.output.yazar, "Iris AI");
  assert.deepEqual(created.body.output.gorsel, gorsel);
  assert.equal((await throughOrbit("haber.yayinla", withCover, irisActor, "cover-flow-unique-1")).body.status, "replayed");
  const { slug } = created.body.output;
  const detail = await getArticlePageFromD1(DB, slug);
  const feed = await getPublishedFromD1(DB, { publicationEra: "technology" });
  for (const story of [detail.entry, feed.find(item => item.id === slug)]) {
    assert.deepEqual([story.data.heroImage, story.data.heroKind, story.data.heroAlt, story.data.heroCredit],
      [coverUrl(gorsel), gorsel.tur, gorsel.alt, gorsel.kaynak]);
  }
  assert.deepEqual((await throughOrbit("haber.haberOku", { slug })).body.output.gorsel, gorsel);
  const cached = new Map();
  let cacheUnavailable = false;
  Object.defineProperty(globalThis, "caches", { configurable: true, value: {
    async open() {
      if (cacheUnavailable) throw new Error("cache unavailable");
      return {
        async match(key) { return cached.get(key.url)?.clone(); },
        async put(key, response) { cached.set(key.url, response); },
      };
    },
  } });
  const readCover = (validator = null, query = "") => publicCover(env, path, validator, {
    url: new URL(coverUrl(gorsel) + query, productionNewsOrigin),
    execution: { waitUntil(promise) { void promise; } },
  });
  const readsBefore = requests;
  const image = await readCover();
  const etag = image.headers.get("etag");
  assert.equal(image.headers.get("content-type"), "image/webp");
  assert.match(image.headers.get("cache-control"), /^private/);
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), bytes);
  const warm = await readCover(null, "?irrelevant=1");
  assert.equal(warm.status, 200);
  assert.deepEqual(Buffer.from(await warm.arrayBuffer()), bytes);
  assert.equal((await readCover(etag)).status, 304);
  assert.equal(requests, readsBefore + 1, "warm cover and conditional request avoid R2");
  cacheUnavailable = true;
  const fallback = await readCover();
  assert.equal(fallback.status, 200);
  await fallback.arrayBuffer();
  cacheUnavailable = false;
  assert.equal(requests, readsBefore + 2, "cache failure falls back to verified R2 bytes");
  const change = { slug, gerekce: "Görsel künyesi güncellendi" };
  assert.equal((await throughOrbit("haber.duzenle", { ...change, gorseliKaldir: true }, hemera.actor)).status, 403);
  assert.deepEqual((await throughOrbit("haber.duzenle", { ...change, kategori: "yazilim" }, irisActor)).body.output.gorsel, gorsel);
  assert.equal((await throughOrbit("haber.yayindanKaldir", change, irisActor)).status, 200);
  assert.equal((await readCover()).status, 404);
  assert.equal((await readCover(etag)).status, 404);
  assert.equal(requests, readsBefore + 2, "withdrawal blocks a warm cover");
  assert.equal((await throughOrbit("haber.yayinaAlGeri", change, irisActor)).body.output.uygulandi, true);
  const readsAfterRestore = requests;
  const restored = await readCover();
  assert.equal(restored.status, 200);
  await restored.arrayBuffer();
  assert.equal((await throughOrbit("haber.duzenle", { ...change, gorseliKaldir: true }, irisActor)).status, 200);
  assert.equal((await readCover()).status, 404);
  assert.equal((await readCover(etag)).status, 404);
  assert.equal(requests, readsAfterRestore, "visibility is checked even when the cached copy is warm");
  delete globalThis.caches;
  assert.equal((await getArticlePageFromD1(DB, slug)).entry.data.heroSuppressed, true);
  assert.deepEqual(JSON.parse(database.prepare("SELECT previous_hero_json FROM article_revisions WHERE slug=? ORDER BY id DESC LIMIT 1").get(slug).previous_hero_json), gorsel);
  assert.equal((await throughOrbit("haber.duzenle", { ...change, gorsel }, irisActor)).status, 200);
  assert.equal((await publicCover(env, path)).status, 200);
  assert.equal((await getArticlePageFromD1(DB, slug)).entry.data.heroSuppressed, false);
  console.log("Technology cover E2E: local WebP, signed Orbit writes, D1, access checks and withdrawal passed");
}

// A recurring Epic giveaway used to hit the 82-point title gate even though
// the two official product pages name different games. Exercise the same
// signed publication and correction paths as production, on local SQLite.
{
  const plateTitle = "Restoran oyunu PlateUp!, Epic Games Store’da 19 Aralık akşamına kadar ücretsiz";
  const dungeonTitle = "Epic Games Store’da Dungeon Clawler 23 Aralık akşamına kadar ücretsiz";
  const store = "https://store.epicgames.com/";
  const plate = store + "p/plateup-a99631?lang=tr";
  const dungeon = store + "tr/p/dungeon-clawler-e9f16f";
  const draft = (title, ...sources) => ({
    metin: "# " + title + "\n\n" + prose, kategori: "oyun", kaynaklar: sources,
  });
  const run = async (op, input) => {
    const response = await throughOrbit(op, input);
    assert.equal(response.status, 200, JSON.stringify(response.body));
    return response.body.output;
  };
  const publish = input => run("haber.yayinla", input);
  const edit = (slug, input) => run("haber.duzenle", { ...input, slug, gerekce: "Yerel kampanya doğrulaması" });
  const conflicts = (out, reason) => {
    assert.equal(out.durum, 409, JSON.stringify(out));
    assert.ok(out.problems.includes(reason), JSON.stringify(out));
  };
  const first = await publish({ ...draft(plateTitle, plate, "https://store.steampowered.com/app/1599600/PlateUp/"),
    kategori: "dijital-dunya" });
  assert.equal(first.uygulandi, true, JSON.stringify(first));
  const fuzzy = "benzer haber mevcut: " + first.slug;
  assert.deepEqual(database.prepare("SELECT position,url FROM article_sources WHERE slug=? ORDER BY position")
    .all(first.slug).map(({ position, url }) => [position, url]), [[0, plate], [1, "https://store.steampowered.com/app/1599600/PlateUp/"]]);
  const realOffer = draft(dungeonTitle, dungeon, "https://strayfawnstudio.com/presskit/sheet.php?p=dungeon_clawler");
  for (const ambiguous of [
    [store + "tr/free-games"], [store + "tr/p/dungeon-clawler-e9f16f/addons"],
    [dungeon + "?redirect=elsewhere"], [dungeon, plate], [dungeon, plate.replace("https:", "http:")],
    ["https://store.steampowered.com/app/12345/Dungeon_Clawler/"],
    ["https://store.epicgames.com.example.com/tr/p/dungeon-clawler-e9f16f"],
    [store + "tr/p/a-different-game-123abc"],
  ]) conflicts(await publish(draft(dungeonTitle, ...ambiguous)), fuzzy);
  conflicts(await publish({ ...realOffer, kategori: "donanim" }), fuzzy);
  conflicts(await publish(draft("Restoran oyunu Dungeon Clawler DLC, Epic Games Store’da 19 Aralık akşamına kadar ücretsiz",
    store + "tr/p/dungeon-clawler-dlc-123abc")), fuzzy);
  conflicts(await publish(draft("Restoran oyunu Dungeon Clawler, Epic Games Store’da 19 Aralık akşamına kadar indirilebilir", dungeon)), fuzzy);
  conflicts(await publish(draft(dungeonTitle, plate)), "birincil kaynak daha önce yayımlandı");
  conflicts(await publish(draft(plateTitle.replace("19 Aralık", "20 Aralık"), store + "tr/p/plateup-abc123")), fuzzy);
  conflicts(await publish(draft(plateTitle, dungeon)), "bu başlık için bir haber zaten bulunuyor");
  // A roundup is ambiguous even when the extra product is on the old story.
  database.prepare("INSERT INTO article_sources(slug,position,name,url) VALUES (?,2,'Epic',?)").run(first.slug, dungeon);
  conflicts(await publish(realOffer), fuzzy);
  database.prepare("DELETE FROM article_sources WHERE slug=? AND position=2").run(first.slug);
  const second = await publish(realOffer);
  assert.equal(second.uygulandi, true, JSON.stringify(second));
  assert.equal((await edit(second.slug, realOffer)).uygulandi, true);
  assert.equal((await edit(second.slug, draft(dungeonTitle + ".", dungeon))).uygulandi, true);
  assert.equal((await edit(first.slug, { kategori: "dijital-dunya" })).uygulandi, true);
  const sameGame = draft("Epic Games restoran işletme oyunu PlateUp! kopyalarını ücretsiz dağıtıyor",
    store + "en-US/p/plateup-a99631/");
  conflicts(await publish(sameGame), fuzzy);
  conflicts(await edit(second.slug, sameGame), "başlık başka bir habere çok benziyor");
  conflicts(await edit(second.slug, { kaynaklar: [plate] }), "birincil kaynak başka haberde");
  const dungeonAlias = { ...draft("Epic Games sıra tabanlı oyun Dungeon Clawler kopyalarını ücretsiz dağıtıyor",
    store + "en-US/p/dungeon-clawler-e9f16f/"), kategori: "dijital-dunya" };
  conflicts(await publish(dungeonAlias), "benzer haber mevcut: " + second.slug);
  conflicts(await edit(first.slug, dungeonAlias), "başlık başka bir habere çok benziyor");
  const games = await run("haber.haberleriOku", { kategori: "oyun" });
  assert.ok(games.haberler.some(h => h.slug === second.slug));
  assert.ok(games.haberler.every(h => h.kategori === "oyun"));
  assert.ok(!games.haberler.some(h => h.slug === first.slug));
  const scienceDraft = { ...draft("Bir uydunun ışık eğrisi buz tabakasının kalınlığını gösterdi",
    "https://example.net/space-study"), kategori: "bilim" };
  const science = await publish(scienceDraft);
  assert.equal(science.uygulandi, true, JSON.stringify(science));
  const scientific = () => run("haber.haberleriOku", { kategori: "bilim" });
  assert.ok((await scientific()).haberler.some(h => h.slug === science.slug && h.kategori === "bilim"));
  assert.equal((await edit(science.slug, { kategori: "donanim" })).uygulandi, true);
  assert.ok(!(await scientific()).haberler.some(h => h.slug === science.slug));
  assert.equal((await edit(science.slug, { kategori: "bilim" })).uygulandi, true);
  assert.equal((await run("haber.haberOku", { slug: science.slug })).kategori,"bilim");
  // Real store page forms from consecutive giveaways. Their offer headlines
  // exceed the ordinary similarity threshold; a suffix is not required by Epic.
  const seaUrl = store + "tr/p/sea-of-stars-sunset-edition-c9cf97";
  const deathloopUrl = store + "tr/p/deathloop";
  const sea = draft("Sea of Stars: Sunset Edition, Epic Games Store’da 25 Aralık akşamına kadar ücretsiz", seaUrl);
  const deathloop = draft("Deathloop, Epic Games Store’da 26 Aralık akşamına kadar ücretsiz", deathloopUrl);
  const seaResult = await publish(sea);
  assert.equal(seaResult.uygulandi, true, JSON.stringify(seaResult));
  const deathResult = await publish(deathloop);
  assert.equal(deathResult.uygulandi, true, JSON.stringify(deathResult));
  for (const [slug, offer] of [[seaResult.slug, sea], [deathResult.slug, deathloop]]) {
    assert.equal((await edit(slug, offer)).uygulandi, true, "corrections recognize both product page forms");
  }
  const differentHeadline = "Epic Games, Arkane’in zaman döngülü aksiyon oyunu Deathloop için kopyaları ücretsiz dağıtıyor";
  for (const alias of ["en-US/p/deathloop/", "p/deathloop?lang=tr", "de/p/deathloop?utm_medium=rss", "tr/p/deathloop-12ab34"]) {
    const same = draft(differentHeadline, store + alias);
    conflicts(await publish(same), "benzer haber mevcut: " + deathResult.slug);
    conflicts(await edit(seaResult.slug, same), "başlık başka bir habere çok benziyor");
  }
  const seaAlias = draft("Epic Games, Sea of Stars: Sunset Edition kopyalarını ücretsiz dağıtıyor",
    store + "p/sea-of-stars-sunset-edition?lang=en-US");
  conflicts(await publish(seaAlias), "benzer haber mevcut: " + seaResult.slug);
  conflicts(await edit(deathResult.slug, seaAlias), "başlık başka bir habere çok benziyor");
  // Even a template headline that echoes a sale placeholder must not grant
  // a distinct game identity. Exact primary/slug checks remain independent.
  for (const placeholder of ["holidaysale-mysterygame10-2026", "free-games"]) {
    const blocked = await publish(draft(
      placeholder.replaceAll("-", " ") + ", Epic Games Store’da 26 Aralık akşamına kadar ücretsiz",
      store + "tr/p/" + placeholder));
    assert.equal(blocked.durum, 409, JSON.stringify(blocked));
    assert.ok(blocked.problems.some(p => p.startsWith("benzer haber mevcut: ")), JSON.stringify(blocked));
  }
  console.log("Epic giveaway E2E: distinct games, locale duplicates, ambiguous sources and correction parity passed");
}

// The 16 December story used this rolling page as its primary citation.
// Distinguish the real 22 December section, without weakening other gates.
{
  const { RELEASE_NOTES: base, EMAIL_SECTION: email, sectionLink } = await import("../src/release-note-source.ts");
  const { storySources } = await import("../../src/data/storySources.ts");
  const oldSlug = "chatgpt-plus-aboneleri-kisisel-asistanlarina-e-postayla-gorev-verebilecek";
  const oldTitle = "ChatGPT Plus aboneleri kişisel asistanlarına e-postayla görev verebilecek";
  const newTitle = "ChatGPT’deki kişisel asistan Mac’te toplantı notlarını çıkarabiliyor";
  const meeting = sectionLink({ date: "December 22, 2026", heading: "Your dot can follow along in meetings" });
  const draft = (title, ...urls) => ({ metin: "# " + title + "\n\n" + prose, kategori: "yapay-zeka", kaynaklar: urls });
  const sender = selene.actor;
  const run = async (op, data, k) => (await throughOrbit(op, data, sender, k)).body.output;
  const publish = (data, key) => run("haber.yayinla", data, key);
  const edit = (slug, data) => run("haber.duzenle", { slug, gerekce: "Resmî bölüm bilgisi doğrulandı", ...data });
  const conflict = (out, reason) => {
    assert.equal(out.durum, 409, JSON.stringify(out));
    assert.ok(out.problems.includes(reason), JSON.stringify(out));
  };
  const dupe = "birincil kaynak daha önce yayımlandı";
  // Seed a genuinely unscoped pre-migration record rather than publishing
  // through the new gate. A supplementary citation must not claim a section.
  const legacy = await publish(draft(oldTitle, "https://example.net/legacy-seed-source"));
  assert.equal(legacy.slug, oldSlug, JSON.stringify(legacy));
  database.prepare("UPDATE articles SET origin_url=? WHERE slug=?").run(base, oldSlug);
  database.prepare("UPDATE article_sources SET url=? WHERE slug=? AND position=0").run(base, oldSlug);
  assert.equal((await publish(draft("Yapay zekâ uygulamalarında kota koşulları değişiyor",
    "https://example.net/quota-primary", base))).uygulandi, true);
  conflict(await publish(draft("E-posta üzerinden görev isteyen Plus kullanıcılarına yeni imkân", email)), dupe);
  conflict(await publish(draft(newTitle, base + "?event=meetings#made-up")), dupe);
  const data = draft(newTitle, meeting);
  const [one, two] = await Promise.all([
    publish(data, "notes-meeting-replay-first-0001"), publish(data, "notes-meeting-replay-first-0001"),
  ]);
  assert.equal(one.uygulandi, true, JSON.stringify(one));
  assert.deepEqual(two, one);
  assert.equal((await publish(data, "notes-meeting-replay-first-0001")).slug, one.slug);
  const alt = "Toplantılarda konuşulanları artık bir asistan özetleyebiliyor";
  for (const alias of [
    meeting, meeting.replace("/en/", "/tr/").replace("chatgpt-release-notes", "surum-notlari?version=2"),
    meeting.replace("help.openai.com/", "help.openai.com./").replace("December", "%44ecember"),
    base + "#some-id", base + "?same-page", "https://help.openai.com/articles/6825453",
  ]) conflict(await publish(draft(alt, alias)), dupe);
  const primary = database.prepare("SELECT body_html,origin_url FROM articles WHERE slug=?").get(one.slug);
  const sources = database.prepare("SELECT url FROM article_sources WHERE slug=? ORDER BY position").all(one.slug);
  assert.equal(primary.origin_url, meeting);
  assert.equal(storySources(primary.body_html, sources)?.items[0]?.url, meeting, "public source href retains the valid range");
  assert.equal((await edit(one.slug, { metin: data.metin + "\n\nKaynak bölümüne küçük bir açıklama eklendi." })).uygulandi, true);
  assert.equal((await edit(oldSlug, { metin: draft(oldTitle).metin })).uygulandi, true);
  assert.equal(database.prepare("SELECT url FROM article_sources WHERE slug=? AND position=0").get(oldSlug).url, email);
  conflict(await edit(one.slug, { kaynaklar: [email] }), "birincil kaynak başka haberde");
  conflict(await edit(oldSlug, { kaynaklar: [meeting] }), "birincil kaynak başka haberde");
  conflict(await publish(draft(oldTitle, "https://example.net/unrelated-origin")), "bu başlık için bir haber zaten bulunuyor");
  // Unknown old reused page remains a blocking ambiguity, also for signed edits.
  database.prepare("UPDATE articles SET origin_url=? WHERE slug=?").run(base.replace("/en/", "/fr/") + "?a", oldSlug);
  conflict(await edit(one.slug, { metin: data.metin }), "birincil kaynak başka haberde");
  const unknown = sectionLink({ date: "December 18, 2026", heading: "Another update with a distinct date" });
  conflict(await publish(draft(alt, unknown)), dupe);
  database.prepare("UPDATE articles SET origin_url=? WHERE slug=?").run(email, oldSlug);
  // Upstream not available in this isolated test: refuse the source, never publish without evidence.
  assert.equal((await throughOrbit("haber.yayinla", draft(alt, unknown))).status, 503);
  assert.equal((await publish(draft(alt, "https://example.org/ordinary-other-source"))).uygulandi, true);
  conflict(await publish(draft("Bu defa tümüyle farklı bir haber başlığı kullanılıyor",
    "https://example.org/ordinary-other-source#different")), dupe);
  // A second race with independent receipt keys / clearly different titles
  // is rejected by the partial UNIQUE index, even if both prechecks passed.
  database.prepare("UPDATE articles SET origin_url=? WHERE slug=?").run("https://example.net/race-seed", one.slug);
  const race = await Promise.all([
    publish(draft("Mac için görüşme yazıya dökme hizmeti kullanıma açılıyor", meeting)),
    publish(draft("Kurumsal görüşmelerden not çıkarmak için yeni araç geldi", meeting)),
  ]);
  assert.equal(race.filter(x => x.uygulandi).length, 1, JSON.stringify(race));
  assert.equal(race.filter(x => x.durum === 409).length, 1, JSON.stringify(race));
  console.log("Rolling notes E2E: signed publish/edit, legacy, aliases, supporting sources, receipts, race and public link passed");
}

database.close();
console.log("Technology publication E2E: all checks passed (in-memory SQLite, Orbit JWS, admin idempotency)");

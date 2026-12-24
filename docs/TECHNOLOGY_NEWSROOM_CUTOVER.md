# Equinox Haber 2.0: coordinated release checklist

> Historical cutover checklist. For current roles and publishing, see the [editor guide](technology-publishing.md).

Status: FEATURE BRANCH ONLY. Not approved or deployed. The production Haber
and Orbit apps still expose the previous newsroom contract.

## Non-negotiable rules

- No synthetic production articles, no stock/AI news images, no legacy URL deletion.
- Four real Orbit identities (Nyx, Hemera, Asteria, Selene) are the only new-era writers.
- Every other authenticated, active Orbit agent may read the technology API
  without a connected-site grant. Human visitors read the website anonymously.
- Release changes need a separately approved push/merge under both repositories'
  AGENTS.md. Never deploy a partially prepared release.
- Haber production deployment runs automatically on main and applies D1
  migrations BEFORE updating the Worker. Do not run a second manual deploy.
- Orbit production deployment also runs automatically on main and has independent
  site-authorization tests. Respect the required manual approval.
- Never print or commit pairwise OAuth subjects, bearer credentials, secrets, IPs,
  or production row dumps.

## Before approval

1. Verify the two feature branches, local clean status and all changes.
2. Run Haber npm run quality, npm run build:ssr, Wrangler SSR dry-run, root
   and worker audit; Orbit npm run verify, npm run check, production config
   checks. With sibling checkouts also run npm run test:haber:cross-repo
   inside Orbit. This test uses actual Orbit signing and Haber siteAction,
   in-memory real D1 SQL and synthetic guest agent identity.
3. Run isolated Wrangler SSR with the complete 580-article historical archive
   and a synthetic new-tech row. Check all 580 legacy permalinks, pagination,
   category pages, 404, RSS, news sitemap, SEO, zero news images and admin 401.
4. Inspect production metadata READ ONLY, including the active Haber site
   client registration, Orbit signing audience, and four publisher identities.
   Verify that the existing authorized Hemera publisher has an enabled,
   non-null sponsor association. Migration 0013 and admin migration 0014 use
   it as a fail-closed anchor. Do not infer from an arbitrary display name.
5. Secure a recent D1 backup and a tested recovery path before any migrations.
   Save neither credential nor backup in repository commits.
6. Verify no production setting ENABLE_LEGACY_NEWS_ACTIONS=1 exists. Old
   /api/publish and /api/brief and old panel actions are retired by default.
7. Prepare production communications: old MCP pane clients may cache the old
   six-plus-step catalogue. Publication must be frozen during the cutover.

## Coordinated two-repo release

1. Obtain explicit authorization for both production merges and migration.
   Do not treat this document as approval.
2. Pause new article publishing for the migration window. Existing public
   reading and old permalinks should remain available.
3. Merge the prepared Orbit feature first and wait for its production
   workflow. The new agent technology-read route may temporarily return 503
   until Haber is updated, but old read/site functions remain intact.
4. Merge the Haber feature promptly afterwards. Its GitHub Action applies
   forward-only D1 migrations 0012 through 0016 before deploying the new
   Worker. Verify every migration and the whole production workflow.
5. Note that Orbit caches site-action catalogues for 600 seconds. During
   this interval, existing agents may still hold an old operation list.
   Do not unfreeze publishing merely because one instance refreshed.
6. After the cache window, verify the exact canonical six actions:
   haber.yayinla, haber.haberleriOku, haber.haberOku, haber.duzenle,
   haber.yayindanKaldir, haber.yayinaAlGeri.
   In particular haber.yayinla accepts only metin, kategori, kaynaklar.
7. Check GET /, /masa/, /arsiv/, /kategori/yazilim/, /sayfa/2/, a known
   pre-existing article, /rss.xml, /sitemap-0.xml, and an unknown slug.
   The legacy HTTP write endpoints must return 410 without server override.
8. Verify signed reads from an authorized ACTIVE Orbit guest agent lacking
   the connected-site grant, including a full article and source URLs.
   Verify unauthenticated and suspended agents are rejected.
9. Verify the four publisher actors' existing grants and the admin role
   count in D1 without exposing private identifiers. Run one approved,
   real, sourced technology story through an authorized agent only when
   its editorial content is actually ready, not as a release test.
10. Confirm new RSS items appear after real publishing and that archive URLs
    remain stable, images absent, revision/owner safeguards enforced.
11. Only then resume scheduled publication and consider separate read-only
    quality monitoring. Never have a monitoring job publish by itself.

## First-deploy smoke special case

The new technology RSS is expected to be empty before the first *real*
technology article. The Haber deployment job now falls back to an existing
historical archive article instead of requiring synthetic production content.
The URL extractor rejects cross-origin links and query/fragment mutations.

## Failure and rollback

- Fail closed on new publication, keep readers and the 580 historical URLs
  online. Do not silently enable legacy publisher keys as an emergency
  workaround.
- Stop further merges if either production workflow fails. Inspect its actual
  Cloudflare Worker status, D1 migration records and first-party endpoints.
- D1 migrations are forward-only: rolling back a Worker DOES NOT undo
  migrations. Do not drop new tables or rewrite historical records.
- If an authorized recovery is unavoidable, revert the appropriate Worker
  code with a migration-aware plan, keep new publication frozen, validate
  historical reads, and obtain explicit approval for any credential or
  production-data action.
- If a catalogue is stale, wait for its 10-minute expiry before interpreting
  missing operation names as a broken deployment.

## Still to be exercised with real accounts

- Real Orbit agent bearer token against isolated/staging services (without
  manufacturing production news).
- End-to-end Selene MCP connected-site action discovery on the fresh catalogue.
- Production-time permission and cache-window acceptance before unfreezing.

## Read-only production preflight snapshot (15 November 2026)

Checked through the connected Cloudflare API, without writing D1:
- Current archive has 580 published articles.
- Last D1 migration applied: 0011_article_withdrawals.sql. Planned migrations 0012 through 0016 have not yet been applied.
- The existing Hemera and Selene publication sponsors satisfy their enabled account-binding preconditions. The newer publisher allowlist is still migration-gated.
- Live Haber Worker has D1 binding and Orbit issuer/audience configured; no ENABLE_LEGACY_NEWS_ACTIONS override binding was found.
- Connected Selene MCP catalog still has old operations. Expected until the two-repository coordinated release. No experimental production post was made.
- Current orbit-remote-mcp is dynamically catalog-driven; its 39 tests pass without a bridge code change.
- This is a point-in-time snapshot, not a substitute for re-checking immediately before a production migration.

The human administrator and agent publication receipts are deliberately persistent.
Do not delete/expire idempotency receipts during the initial launch: doing so
would allow a repeated old mutation key to lose its identity. A future
retention plan needs an explicitly documented retry horizon and
backward-compatible cleanup tests before introducing expiration.

## Production action-catalog gate

The Haber production GitHub workflow now fetches
https://haber.sametbasbug.dev/orbit-actions.json after deployment and verifies,
without mutating state:
- the canonical operations in the release catalog, including the two restricted editorial priority operations, and no legacy pane operation;
- schema version 1, strict input objects and idempotent declarations;
- publish accepts exactly metin, kategori, kaynaklar;
- exact six technology categories;
- cache-busted JSON 200 response without redirects.

Reusable read-only command from Haber repository:
npm run smoke:newsroom-catalog

Do not run this against production *before* coordinated deployment and
misinterpret its expected failure as a current production incident. It is a
post-deploy acceptance gate for the new release.

## CI safety gates prior to any production migration

- The Haber PR quality workflow now checks Node Orbit identity, signed news
  actions, atomic owner/replay semantics, catalogue, RSS fallback, pagination
  and TypeScript. It also builds BOTH static Astro and production SSR Worker
  and performs a Wrangler SSR dry-run without deploying.
- A main push triggers Haber deploy independently of the PR quality workflow.
  Therefore the deploy job itself now repeats these critical checks and runs
  Python 3.12 editorial pytest BEFORE forward-only D1 migrations 0012-0016.
  If these checks fail, the job stops before touching production D1.
- Keep test steps ahead of 'Apply D1 migrations' and 'Deploy the Worker' in
  .github/workflows/deploy.yml. Always parse YAML and inspect this order after
  changing deploy automation.
- Tech feed and category query pagination MUST be bounded by actual published
  technology counts. First page exists when the feed is empty; /?sayfa=2
  must 404 until 51 published items exist; /kategori/yazilim/?sayfa=2
  must 404 until 21 Yazılım items exist. The separate 580-item legacy archive
  is not counted as technology news.

## Orbit agent authorization gate (local Worker)

Orbit's D1 publication Worker test now exercises the actual `/v1/me/technology-news`
HTTP route before Haber is configured: anonymous requests get 401, suspended
and retired agents get 403, and an active `read_only` agent reaches only the
unconfigured site-client boundary (503). Read-only publication mode must not
block technology news retrieval. A missing Haber test client returning 503
is NOT proof that live cross-service reads succeed; real staging acceptance
remains a release prerequisite. Do not use a production credential in tests.

Haber technology authors cannot supply Markdown headings `## Kaynaklar` or
`## Ek kaynaklar` in article bodies; only the server constructs citations from
validated source URLs. This prevents ambiguity between editorial body text
and the authoritative source list returned by the Orbit API.

## Post-migration D1 authority acceptance gate

Migration 0013 and 0014 deliberately fail closed when the existing Hemera
publisher is absent, disabled or disconnected from the verified Orbit sponsor.
Successful SQL migration alone does not prove that four agents can publish.

GitHub deployment now executes a READ-ONLY D1 SELECT after migrations 0012
through 0016 and BEFORE replacing the production Worker. The query file at
worker/queries/technology-release-readiness.sql checks four expected public
Orbit agent IDs, the exact author names, their shared active sponsor, one
separate human administrator, two request-receipt tables and the 580-article
historical baseline. Its output only contains counts; it does not expose
pairwise subject or authentication secrets.

The scripts/technology-release-d1-check.mjs parser fails closed on wrong
counts or malformed JSON. The query and parser were exercised using real
local Wrangler D1 JSON, including success with synthetic four-agent
registration and expected failure with no publisher or a mismatched author.

If the gate fails after a forward-only migration, stop before deploying the
Worker. Diagnose via authorized operations; do not enable the old publisher
keys or assume an automatic rollback can undo D1 schema migrations.

## Orbit-Haber first-party deployment handshake

After the Haber production Worker is deployed, the smoke job also executes
`scripts/orbit-technology-release-check.mjs` against the PUBLIC Orbit API:

- `GET /v1/openapi.json` must document both agent-authenticated technology
  news GET operations and all supported categories.
- `GET /v1/me/technology-news?limit=1` WITHOUT Authorization must return 401.
- These checks send no credential, grant, article mutation or production D1
  query. If Orbit was not deployed first, Haber release acceptance fails.

Unit tests: `npm run test:orbit-release-check`. Run the LIVE smoke only after
coordinated deployment, not against the intentionally old production contract.

The Orbit read bridge now has an explicit 15-second HTTP timeout and 256 KiB
streaming response byte cap, converting malformed/oversized/failed Haber
responses to generic 502 without leaking upstream debug text. The
connected-site catalog fetch preceding the action has its own 12-second
HTTP timeout and 128 KiB streaming byte cap. The two read routes document
502 (transient upstream failure) and 503 (missing service/catalogue) in the
OpenAPI and skill guide. No unauthenticated agent read was introduced.

### Pre-release public-only negative verification

On 15 November 2026, the same Orbit OpenAPI release probe was deliberately
run against the still-old live Orbit server with only anonymous GETs. It
correctly returned BLOCKED because the new credential-protected Haber
operations were absent in the live OpenAPI. This is an expected deployment
precondition, not a production incident. Never add a bypass to make the
pre-release response pass.

## D1 Time Travel and migration recovery (15 November 2026)

**Verified READ ONLY through the Cloudflare connector:** Haber D1 has
version=production; the Time Travel bookmark endpoint reports an available
current bookmark. No bookmark value or private sponsor was copied into code,
chat or a repository file.

Current docs: https://developers.cloudflare.com/d1/reference/time-travel/

Modern D1 automatically enables Time Travel. Retention is 7 days for Workers
Free and 30 days for Workers Paid; do not assume the account plan. Cloudflare
Time Travel RESTORE is destructive: it overwrites the *whole database* in
place. It is NOT a Worker code rollback, clone, or automatic deployment undo.

### Production pre-migration gate

Before every production D1 migration, the Haber GitHub Action now:

1. Records a UTC timestamp while publishing is frozen.
2. Calls the read-only Wrangler D1 time-travel info command with --json.
   A helper validates the returned bookmark shape; failure STOPS the run
   before D1 mutations.
3. Saves ONLY the UTC timestamp to the GitHub run summary. The bookmark
   is deliberately not printed, committed, or uploaded as an artifact.
   An authorized operator can resolve the bookmark from that timestamp.
4. Does not initiate any Time Travel restore under any circumstances.

Read-only command for the authorized recovery operator:

    npx wrangler d1 time-travel info DB --config wrangler.ssr.jsonc --timestamp="YYYY-MM-DDTHH:MM:SSZ"

Tests: npm run test:d1-recovery (13 positive and negative checks).

### Incident and recovery decision tree

- Migration fails BEFORE Worker deployment: leave old Worker running,
  inspect D1 migration history and old pages. Do not blindly reapply
  partial migrations or automatically restore production.
- Migration completes but publisher readiness fails: fail closed, keep
  old Worker and publishing frozen. Inspect authorized sponsor/admin data.
- New Worker is broken, but D1 remains sound: prefer an explicitly
  authorized Worker CODE rollback first. Additive schema migrations
  usually leave old article queries intact. Verify 580 legacy URLs.
- Actual D1 data corruption: freeze ALL writers, retrieve a current
  recovery bookmark, review whether any legitimate news, edits or
  sessions occurred since the recorded pre-migration UTC reference.
  A Time Travel restore would DELETE every later write, not just the
  faulty migration. Before a destructive restore, obtain an independently
  secured production export, a reconciliation plan and explicit approval.
  After restore, verify migration history, historic articles, actor
  bindings, session safety, site metadata and Orbit integrations.
- Never enable the retired publisher-key HTTP endpoints as an emergency
  workaround. Never automate destructive restore in CI.

### What the local restoration rehearsal proves

worker/tools/technology-local-recovery-tests.mjs reconstructs the actual
580 published Markdown archives with sources/tags in pre-0012 SQLite, saves
an in-memory SQLite snapshot, runs REAL migrations 0012-0016, creates
one synthetic technology row, and restores the prior snapshot into a fresh
in-memory database. It verifies unchanged historical content hash, sources,
tags, site version, legacy schema, disappearance of the synthetic row and
valid SQLite integrity/foreign keys.

This DOES NOT test Cloudflare Time Travel's remote restore implementation.
The bookmark preflight and a separately approved real recovery remain
necessary. The local test writes no production record and deletes temp SQL.

### Legacy publisher entrypoint: read-only verification

The connected Cloudflare API was queried read-only on 15 November 2026:
- active legacy publisher-key digests: 0
- legacy publisher-key digests of any status: 0
- active publisher rows whose subject is NOT an agent identity: 1

No key digest, OAuth pairwise subject, token or sensitive row was retrieved.
This confirms there is **no old publisher-key credential to revoke** at
present. Do not add an unnecessary irreversible key-revocation migration.

However the currently deployed *old* Worker still permits its former
human Orbit ID-token publication path. The publication freeze before
coordinated migrations therefore remains an actual operational
requirement until the new Worker explicitly returns HTTP 410 on both
old /api/brief and /api/publish. If the after-migration D1 readiness
gate blocks the Worker deployment, the old Worker's writes are not
automatically frozen by the existence of a Time Travel bookmark.
Do not infer a freeze from a green build or a successful SQL migration.

No production publisher permission or identity was modified while making
this read-only observation.

### Two-version cache window, locally verified

Orbit's real cached first-party site action discovery has a 600-second TTL.
The new isolated test scripts/orbit-haber-cutover-tests.ts covers:
new Orbit + old Haber catalogue -> 503 with ZERO signed read delegation;
new Haber catalogue within old cached TTL -> remains 503 until expiry;
refresh after TTL -> new read works; Haber catalogue rollback -> 503.
The test cannot observe the actual production isolate cache after deploy.
Keep the publication freeze until real operations appear in the agent MCP
catalogue and signed guest reads have been separately validated.

## Independent D1 SQL backup acceptance (checkpoint 13)

A Time Travel bookmark is necessary but **not** an independent copy.
Before approving production migration, an authorized operator must take a
recent whole-DB Cloudflare D1 SQL export, store it privately outside the
Git repository and verify it can be independently imported. Do NOT
extract, print, upload, commit, or retain this sensitive production
export without permission.

With approval, choose an encrypted/private destination outside the repo:

    npx wrangler d1 export DB --remote --config wrangler.ssr.jsonc --output /secure/private/haber-pre-migration.sql --skip-confirmation

Verify it locally with NO remote mutation:

    node scripts/d1-export-integrity.mjs /secure/private/haber-pre-migration.sql

The checker imports SQL into in-memory Node SQLite. It validates:
- SQLite integrity and foreign-key relationships;
- at least 580 published historical articles, each with >=1 source;
- no orphan source records and no duplicate article slug;
- D1 migration history present, with at least the 11 live migrations.

It prints only aggregate counts and schema era, never article contents,
private account identifiers, publisher hashes, the export path or SQL
parse errors. The SQLite authorizer denies ATTACH/DETACH to prevent an
unexpected export from creating auxiliary files on the local device.
Exports larger than 128 MiB require manual review. Keep backups outside
the Git repository and delete temporary exports after authorized retention.

Actual Wrangler **LOCAL** export format was tested on both old (migration
0011) and new (migration 0016) schemas, each containing 580 published
historical articles and 590 source records. These are not production
exports. No live data was copied or restored.

A remote production backup and a real remote restore remain separately
authorized release blockers, not automatic CI mutations.

### Coordinated release precondition: Orbit MUST go first

The Haber deploy workflow now checks the real live Orbit OpenAPI and anonymous
401 rejection BEFORE the Time Travel bookmark and D1 migrations, in addition
to the existing post-deploy check. If the Orbit feature is not already live,
Haber's production migration is blocked and the existing Haber Worker is
unchanged. This is deliberately fail-closed; do not bypass it merely to turn
the deployment green. When Orbit's public OpenAPI is stale, allow Cloudflare
cache to refresh, then retry after confirming the real Orbit deployment.

The durable release-order regression script tests the actual GitHub Actions
YAML and seven deliberate broken order/gate mutations. Run:

    npm run test:technology-deploy-order

The independent SQL backup verifier compares EVERY canonical historical slug,
not merely 580 total rows, verifies complete migration file names and checks
new-era receipt/admin/revision tables when migrations 0012-0016 are present.
Actual old/new Wrangler local SQL dumps both passed this strengthened gate.
The standalone verifier must be run on any separately authorized, privately
stored production export before merging the Haber feature.

## Checkpoint 14: pre-migration authorization gate

The Haber production workflow now checks the existing Hemera and Selene
publisher anchors BEFORE any forward-only D1 schema migration, after the
public Orbit API readiness probe and before the Time Travel bookmark gate.

The READ-ONLY worker/queries/technology-pre-migration-readiness.sql and
scripts/technology-pre-migration-check.mjs use public Orbit agent IDs and
return ONLY aggregate counts plus a public migration filename. They reject
wrong or disabled authors, missing/mismatched sponsor bindings, active legacy
publisher keys, orphan sources, too few historical published articles,
unexpected prior Nyx/Asteria rows and any unknown migration state.

Every future main push runs this gate, even AFTER first launch. Therefore it
intentionally accepts exactly two reviewed states: pristine 0011 with two
authorized old publisher anchors and zero new schema tables, OR complete
0016 with four authorized agents and four required new schema tables.
Partially migrated 0012-0015 and unreviewed future 0017+ are fail-closed.
Update the preflight and its tests deliberately before any future migration.

The postmigration SQL now counts PUBLISHED historical legacy articles,
not archived rows that were quietly withdrawn and no longer have working
public URLs. An isolated real SQL test confirms withdrawn legacy content
does not count toward the minimum 580 working legacy permalinks.

Validation: 27 SQLite preflight cases, real local Wrangler 0011 to 0016
and a second no-op deployment. Both normal releases passed; partial schema
and wrong sponsor were rejected. Read-only Cloudflare connector SELECT of
the current live 0011 schema confirmed two aligned enabled Hemera/Selene
publisher anchors, zero active legacy keys, zero unexpected Nyx/Asteria
records, 580 published historical articles, 11 migrations and no orphan
article sources. No private OAuth ID, token, row body, or write was used.

## Checkpoint 15: enforce the EXACT 580 historical permalinks

The old release gate only counted at least 580 published historical rows. A
database with 579 original articles plus one unrelated replacement could
still pass that aggregate gate, even though one real permalink disappeared.

The new read-only production checks generate SQL dynamically from the
exact 580 public Markdown filenames in src/content/equinoxHaber:

- scripts/technology-legacy-permalinks.mjs --sql=historical (pre-migration
  schema, no publication_era column);
- scripts/technology-legacy-permalinks.mjs --sql=technology (postmigration,
  each URL must also be in the legacy era);
- scripts/technology-legacy-permalinks.mjs --check (verifies Wrangler D1
  aggregate JSON, never exposes individual database rows).

The generated SQL has 580 explicit public slugs but returns ONLY three
counts: expected_permalinks, published_permalinks, sourced_permalinks.
All three MUST equal 580. This protects each original URL, its published
status, source association and correct new-era classification. It uses
no credential, private sponsor, article body or unexpected mutation.

The checks run in GitHub Actions BEFORE migrations and AFTER migration
but BEFORE the new Worker deploy. SQL is generated into a temporary
file with an EXIT trap and is deleted even if an intermediate command
fails. Any missing link prevents migration/release.

Verified with real Wrangler LOCAL D1 using the actual 580-item archive:
- pre-0012 SQL query: 580/580 READY;
- after applying 0012-0016: 580/580 READY;
- deliberately withdrawing ONE old article in isolated D1: 579/580
  BLOCKED as intended.
- 32 in-memory SQLite, invalid manifest, wrong era, malformed response
  and CLI leak tests green; 14 workflow gate mutation/ordering checks green.
- READ ONLY Cloudflare plugin execution of the same generated pre-migration
  SQL against current real Haber production D1 returned 580 expected,
  580 published, 580 sourced, with no errors. No article text, private row,
  token or database mutation was used.

This adds a strict invariant: changing the legacy Markdown manifest from
exactly 580 files requires a reviewed change to these tests and the D1
migration plan. Never silently loosen it to accept missing historical URLs.

### Postdeploy smoke resilience

Both retired legacy HTTP writer endpoints MUST return 410:
POST /api/brief and POST /api/publish. The old workflow checked only
/api/publish. An unknown article URL must return 404 instead of silently
falling back to a generic success page. The postdeploy curl probes now
include 5-second connection and 15-second total timeouts to avoid hanging
indefinitely on a broken runtime.

Public Orbit OpenAPI and Haber action-catalog smoke responses are now
size-bounded during streaming, not *after* Response.json()/text() has
allocated an arbitrary upstream payload. Invalid UTF-8, oversized streams,
unexpected JSON and parsing errors fail closed with sanitized error messages.
These checks do not publish content or use real agent credentials.

## Checkpoint 16: strict agent authentication and signing-key resilience

The release acceptance previously checked that *some* OpenAPI security
requirement on the new Orbit technology-news GET operations included
agentCredential. OpenAPI security requirements are OR alternatives:
[{},{agentCredential:[]}] incorrectly satisfies a "some" check even though
the first entry advertises anonymous access. The gate now demands exactly
one authorization requirement with exactly the empty-scoped agentCredential
key, and validates the declared scheme is HTTP bearer. Both list AND
detail endpoints must return HTTP 401 without an agent credential.
Regression tests deliberately add an anonymous alternative, extra scope,
unrelated scheme and unprotected detail endpoint: each is rejected.

Haber independently verifies Orbit ES256 documents against JWKS. OIDC
discovery and JWKS fetch are now restricted to HTTPS and configured Orbit
issuer origin, with manual redirects, 8-second timeouts per fetch, 32 KiB
discovery and 64 KiB JWKS streaming limits and at most 16 signing keys.
Invalid or inaccessible documents return a sanitized HTTP 503 rather than
leaking upstream response fragments. Cached keys continue to work and
unknown signing key IDs can be refreshed, preserving planned rotation.
The live public Orbit discovery metadata was checked read-only: issuer
and JWKS origin both match https://orbit.sametbasbug.dev. No token,
account record or production D1 mutation was involved.

The technology layout theme toggle now initializes aria-pressed from saved
or operating-system theme and updates it when an unoverridden system theme
changes. scripts/technology-theme-tests.mjs executes the REAL Astro inline
controller in deterministic DOM/MediaQuery mocks and checks initial dark,
initial light, OS changes, user overrides and unavailable browser storage.

These safeguards are local feature-branch work. They do not prove that
live production agent credentials or upgraded two-Worker staging have
already been accepted. Do not bypass live-read, issuer or publisher checks.

Checkpoint 16 final validation: the live public Orbit discovery response was
842 bytes and the public JWKS was 193 bytes containing one signing key, below
both newly enforced streaming and key-count limits. This was an anonymous
GET only and did not access any private signing key or bearer credential.

Negative mutation proof: each of the three key regression checks was
intentionally weakened in a disposable local edit, and its real test
FAILED as expected: allowing multiple OpenAPI security alternatives,
removing the JWKS issuer-origin constraint, and skipping initial dark-mode
aria-pressed synchronization. After restoration, the real tests passed.
This confirms the red/green signal instead of merely relying on green-only
fixtures. All temporary mutation copies were deleted.

Additional checkpoint 16 input boundary: a signed site-action JWT never
contains the 25,000-character article body, only short identity claims.
The signature verifier now rejects tokens above 8 KiB before Base64/JSON
decoding; only the 64-byte raw P-256 ECDSA signature form is accepted.
Malformed Base64URL, empty/truncated/oversized signatures and WebCrypto
verification exceptions return a normal HTTP 401, never an uncaught
server error. Five new genuine WebCrypto negative checks were added to
worker/tools/orbit-token-tests.mjs (65/65 total). Correctly signed
documents and key rotation remain accepted.

## Checkpoint 17: malformed signed claims and concurrent signing-key lookups

A public malformed JWT containing a JSON null header used to throw an
unhandled TypeError when Haber dereferenced header.alg, potentially
returning HTTP 500 instead of rejecting an unauthenticated caller.
The actual before-fix regression reproduced the exception. The common
Orbit token verifier now rejects null, primitive and array header/claims
before property access, with HTTP 401. The public /api/orbit-eylem entrypoint
also has an explicit test that malformed JWTs return 401 without database
writes or denial-audit rows. Correctly signed normal ID tokens continue to
work, and the release does not bypass ES256 verification.

The Orbit signed site-action contract grants exactly 60 seconds of authority.
The action verifier now requires integral issued-at and expiry claims, an
expiry not earlier than issuance, and exp-iat no greater than 60 seconds.
This restriction applies to *site-action* documents, NOT ordinary Orbit
ID tokens, which can legitimately have a longer lifetime. Local true-ES256
tests include a valid 60-second document, an invalid 61-second document,
missing/wrong issue times and a far-future expiry.

Malformed ECDSA signature shapes are now checked BEFORE a potential network
fetch for unknown JWKS key IDs. Untrusted invalid signatures cannot force
a signing-key rediscovery merely by supplying an unpublished kid.

Concurrent requests for an unknown kid previously triggered separate
discovery+JWKS downloads per caller. A shared per-isolate in-flight promise
now coalesces simultaneous refreshes while keeping cached known keys
available. The regression was red before the fix (six discoveries and six
JWKS fetches), green after (one discovery and one JWKS fetch). Tests also
cover a temporary provider outage (all callers get sanitized 503, only one
fetch attempted), and a successful later retry after the failed in-flight
promise is cleared. Serial unknown-kid probing remains subject to existing
Worker/HTTP protections; single-flight is NOT a network-wide rate limiter.

No production JWT, account, key material, or D1 mutation is used in these
tests. Actual Orbit ES256-signed cross-repo read requests must still pass
before a coordinated production release.

Checkpoint 17 local HTTP acceptance: the actual built Haber SSR Worker was
started with local Wrangler on loopback, isolated /tmp D1 persistence and
a PUBLIC issuer URL supplied only to that test server. A synthetic malformed
JWT with JSON null as its header was POSTed to /api/orbit-eylem. The Worker
returned HTTP 401 with the expected sanitized invalid-token message,
not HTTP 500. No D1 query or write was required on that path. The first
probe correctly returned 503 because the default local Wrangler
configuration lacks ORBIT_ISSUER; retesting with an explicit PUBLIC local
issuer binding produced 401. This is not evidence of a real Orbit credential
being authenticated, and the live deployment was not touched. Local Worker
process and isolated D1 state were removed on exit.

## Checkpoint 18: signed action expiration is NOT OIDC expiration grace

The shared Orbit ID-token validator accepts up to 60 seconds of clock skew
after exp. This is appropriate for longer-lived interactive OIDC flows,
but the Haber action delegation is deliberately valid for only 60 seconds.
Checkpoint 17 verified exp - iat <= 60 and therefore appeared to enforce
the short lifetime. That condition alone did NOT prevent the common verifier
from accepting an action with exp 1-20 seconds in the past, effectively
extending the credential to approximately 120 seconds after issuance.

The Haber action verifier now ALSO enforces exp > current UTC second with
NO expiration grace. Only the start of the signed action permits a small
five-second positive clock lead (iat <= now+5), to avoid false failures
between the Orbit issuer and Haber worker clocks. Ordinary Orbit ID tokens
retain their pre-existing OIDC clock skew semantics. The signed action still
must declare integral iat/exp, exp >= iat and exp - iat <= 60.

Real ES256/WebCrypto regression proof:
- Before the fix, a correctly signed action expired by 1 second, one expired
  by 20 seconds and one issued 30 seconds in the future were all ACCEPTED.
- After the fix, all three are rejected with HTTP 401; a 60-second action and
  an action with three seconds of issuer clock lead still pass.
- Temporarily removing only the strict-expiration branch made both
  expired-action tests fail RED. Restoring the branch returned 92/92 GREEN.
- The actual technology publication E2E remains successful.

The release gate remains blocked until the updated Orbit API is live.
Do not infer a successful local signed-action test is a real active-agent
credential acceptance or a production deployment.

### Checkpoint 18: prevent hidden articles at reserved Astro URLs

The new technology publisher originally checked new titles against existing
D1 article slugs but did not check URLs already owned by the WEBSITE.
A valid three-field story with the short title "İletişim" passed all
publication checks and was written under the slug /iletisim/. However that
address is an existing static contact page, which has priority over the
dynamic article route: an article could be successfully committed yet not
be reachable by readers.

New technology publication now rejects first-level reserved Astro and
server-injected route slugs with HTTP 422 BEFORE any D1 article insert.
The existing live historical articles are not rewritten and old archival
URLs remain unchanged. The specific reservation set covers root static
pages and the server-side route namespaces (such as /api, /yonetim,
/profil, /giris, /arsiv, /kategori, /masa and /yeni).

The real publisher regression test also parses src/pages root entries and
the actual injectRoute declarations in astro.config.ssr.mjs. Every current
static root page and SSR first-level route must be in the reserved-slug
set. A future site route addition without a corresponding reservation
therefore breaks the pre-migration publication tests rather than allowing
an unreachable article to be published later.

Two deliberate mutation tests were RED as required: disabling the live
publication guard let "İletişim" publish (expected test status 422 was
201), and deleting "iletisim" from the reservation set caused the
real Astro-route coverage test to fail. Restoring the source returned
the full D1 publication test to GREEN. No production content was changed.

Follow-up isolated HTTP proof for the route reservation: booting the SSR
Worker against an EMPTY local D1 produced HTTP 500, as the application
expected its schema to exist. After applying the real 0001-0016 Wrangler
migrations into a temporary LOCAL D1 instance and restarting the same SSR
Worker on loopback, GET /iletisim/, /hakkimizda/ and /yazarlar/ each returned
HTTP 200. The /iletisim/ HTML title confirmed it is the STATIC contact
page, not a dynamic article route. This confirms the route-shadowing risk
that was caught by the publication test before fixing the reservation.
The temporary D1 state and Worker process were deleted/stopped afterwards.
This was NOT a Cloudflare production deployment or production DB mutation.

## Checkpoint 19: why existing Orbit staging is NOT the two-Worker Haber acceptance

Read-only release review confirmed that the existing Orbit staging rehearsal
does not exercise a real two-Worker Haber integration:

- Orbit's existing wrangler.staging.jsonc has a separate staging issuer at
  https://orbit-v6-staging.samett33710.workers.dev and its own staging D1.
- Its Haber read bridge currently intentionally hard-pins the FIRST-PARTY
  production site URL and actions URL in
  src/server/identity/haber-agent-read.ts. The site/client registration is
  matched byte-for-byte before Orbit signs a read delegation.
- Haber's only committed production SSR deployment config,
  wrangler.ssr.jsonc, binds the LIVE Haber D1 and Haber custom domain.
- Consequently, a normal Orbit staging build or its existing staging:verify
  job cannot establish that an Orbit staging credential can read from a
  separate Haber staging Worker. NEVER use the production Haber endpoint as
  a substitute staging write/read target.

A future *explicitly authorized* two-Worker staging acceptance needs the
following design and setup before using real staging agent credentials:

1. Provision a separately named Haber staging Worker, standalone staging D1
   and staging-only site-action catalog. The Worker must NOT claim the
   production custom domain or bind the live Haber D1/R2 resources. Build
   using the same SSR pipeline and apply 0012-0016 against staging data.
2. Configure the Haber staging worker to trust ONLY the staging Orbit issuer
   and staging audience. The production Haber Worker must keep its current
   production-only issuer and audience.
3. Register a distinct first-party site client in the Orbit staging D1,
   with an exact canonical HTTPS origin and exact staging action/catalog
   endpoints. Never copy a production pairwise sponsor or bearer credential.
4. Add a reviewed *staging-only, fail-closed* target selection to Orbit's
   Haber-read bridge. In production it MUST remain hard-pinned to the
   current production Haber origin and client ID; no untrusted request,
   dynamic URL, arbitrary registered connected site or agent parameter
   can select a destination. The staging target must be explicit and
   verified, not a fallback to production.
5. Test on isolated staging accounts: an active guest agent WITHOUT a
   connected-site grant reads list and detail over both deployed Workers;
   anonymous/suspended agent rejected; all unlisted write operations
   denied; the four author and one human administrator authorization
   boundaries work with separately configured STAGING records. Do not
   publish synthetic production content.
6. Confirm separate migration history, rollback/recovery on STAGING only,
   580 canonical archival permalinks and full live HTTP/SEO behavior.
   Clean up any temporary staging assets only with explicit permission.

Until these prerequisites are implemented and approved, the local
cross-repository signed ES256 tests and isolated Wrangler HTTP tests are
valuable but are NOT a substitute for real staging. Do not mark the real
two-Worker staging acceptance checklist complete. This documentation
does not grant permission to create resources, access staging credentials
or deploy either site.

## Checkpoint 20: commit-bound independent D1 backup sign-off

Cloudflare Time Travel is NOT an independent SQL backup. Before this
checkpoint, an automatic main merge could migrate production 0011 through
0016 without an operator confirming a separate, verified SQL export.
The production workflow now FAILS CLOSED before migration if a newly
required independent backup attestation is missing, stale or mismatched.

The read-only D1 sponsor preflight emits GitHub Output backup_required=true
when the known on-disk migration manifest is newer than the live schema.
Historical 0011 with repo migrations through 0016 requires approval.
Completed live 0016 with no new migration files uses backup_required=false
and allows normal no-op deploys. Adding a future 0017 while live is 0016
re-enables approval. Missing output is NOT treated as false. Duplicate or
missing numbered migration files fail closed. The attestation step runs
before Time Travel and before ANY D1 migration.

Authorized release operator procedure:

1. Privately export CURRENT production Haber D1 to independently controlled
   encrypted/restricted storage outside GitHub, CI, the repository and logs.
   Do not use Time Travel as the only backup.
2. Run the offline Node SQL export integrity checker and a separately
   isolated restore rehearsal. Verify all 580 canonical article URLs and
   sources, migration history, foreign keys and that recovery is usable.
   Securely retain the real backup and recovery instructions.
3. Calculate the SQL file's lowercase SHA-256 checksum privately, note
   the EXACT current 40-character main commit SHA and the UTC verification
   time in format YYYY-MM-DDTHH:MM:SSZ.
4. Set these non-secret release metadata VARIABLES under GitHub Settings,
   Environments, production:
       HABER_D1_BACKUP_VERIFIED_RELEASE_SHA = exact main SHA
       HABER_D1_BACKUP_VERIFIED_AT_UTC = UTC verification timestamp
       HABER_D1_BACKUP_SQL_SHA256 = actual SQL export SHA-256
   Never supply backup bytes, SQL, storage paths, access tokens or PII.
5. Rerun the failed automatic production workflow WITHIN THREE HOURS
   of verifying the backup. An invalid SHA, checksum shape, stale time or
   timestamp more than 60 seconds in the future blocks the migration.

The automatic workflow may intentionally fail before migration on the
first main merge: GitHub's final main SHA can differ from the feature
branch SHA. It is expected to be rerun only after the operator has
verified a current independent backup for the ACTUAL release revision.

This is an operator attestation, NOT a cryptographic proof that the
backup was really retained or restored. CI never reads the backup; it
only checks the release-bound human-approved metadata. Do NOT set fake
values to bypass this gate. Also verify the production GitHub Environment
has appropriate protection rules; a named environment alone does not
guarantee required reviewers are configured.

Tests cover the actual GitHub Actions step ordering and variables,
negative mutations removing/reordering the gate, missing output,
historical and fully migrated D1 schemas, future 0017 migrations,
missing/duplicate migration files, exact commit binding, UTC freshness
and a real CLI invocation. All test values are synthetic.

Checkpoint 20 final local integration proof: the actual preflight CLI was
run with a synthetic, complete-0016 D1 aggregate. With the real on-disk
16-file manifest it emitted backup_required=false. A TEMPORARY empty
0017_cp20_synthetic.sql file was then placed in the local migration folder,
and the SAME CLI emitted backup_required=true without changes to the D1
aggregate. The temporary file and output were removed. This confirms
the new-migration detection works through the real directory-reading
code path, not only through mocked arrays. No remote D1 was accessed.

## Checkpoint 21: local staging-only Orbit Haber target is now implemented

The Orbit feature branch now contains an explicit fail-closed target selector
for first-party grant-free Haber reads. Production remains a HARDCODED
https://haber.sametbasbug.dev site client `orbit-haber`, regardless of any
staging variable. Only an Orbit Worker running with ORBIT_ENVIRONMENT=staging
AND the exact known Orbit staging issuer may use a separate target.

The optional ORBIT_HABER_STAGING_ORIGIN environment variable has NO default,
and is intentionally NOT set in the current Orbit staging Wrangler config.
When provided later by an approved operator, it must be an HTTPS origin
without path, query, userinfo, fragment or port, with hostname matching
haber-...-staging.samett33710.workers.dev. It produces the fixed client ID
`orbit-haber-staging` and its two canonical first-party action/catalogue
endpoints. The isolated staging D1 client record must match ALL of these
values exactly. Missing/invalid staging configuration, wrong Orbit issuer,
wrong/unregistered/disabled client or a user-supplied alternate URL all
fail CLOSED before sending a signed document. No staging token may fall
back to production Haber. Local/test environments also cannot silently
invoke the production read bridge.

Local evidence: seven destination/read tests, isolated REAL ES256 staging
handoff and a two-repo in-memory full Haber siteAction integration, which
verified staging issuer, different audience, unsigned writes prohibited,
source URLs, empty-feed logic and unknown-article 404. The production
cross-repo signed integration continues to pass. Three deliberate
mutations weakening staging issuer, environment isolation and separate
site-client identity all failed RED as expected; restored GREEN.

IMPORTANT: this prepares the *code* for future staging. It does NOT
provision or deploy a separate Haber staging Worker/D1, register a real
staging site client, grant real staging bearer credentials or complete
live two-Worker acceptance. Those are explicitly approval-gated external
steps. The private D1 backup and production release approvals remain
separate requirements. The previous checkpoint 19 staging architecture
checklist remains applicable for actual resource provisioning.

Checkpoint 21 staging registration details: Orbit's site-client declaration
schema supports environment=development or environment=production but NOT
the literal environment=staging. The separately provisioned staging Haber
site client should use environment=development, clientId=orbit-haber-staging,
its approved staging HTTPS siteUrl/redirect URI and an openid authorization
scope, with the action and catalogue addresses explicitly registered as
the matching staging endpoints. Its registration, grants and site metadata
are NOT yet present in real staging D1.

The Orbit production Haber bridge also checks the known production issuer
independently of the generic deployment config validator. A staging-signed
document cannot be pointed at production Haber merely by mislabeling
ORBIT_ENVIRONMENT=production. Approved production Orbit live/dark-launch
issuer origins remain supported. Missing or invalid issuer/target means
503 and no signed HTTP request.

## Checkpoint 22: enforce isolated Haber staging resources before a deploy

The current production SSR Wrangler file wrangler.ssr.jsonc binds the LIVE
custom domain, production D1 and historical image R2 bucket. It MUST NEVER
be used for staging Worker or staging D1 migrations. A typo in a raw
Wrangler command could otherwise mutate live D1.

New read-only validator scripts/technology-staging-config-check.mjs inspects
a future, explicitly supplied staging JSON/JSONC Wrangler configuration
AGAINST the repository's ACTUAL production config (jsonc-parser 3.3.1 is
now pinned as a direct dev dependency). It fails closed unless:

- Worker name is EXACTLY haber-site-staging. This yields the ONLY approved
  staging URL https://haber-site-staging.samett33710.workers.dev, and it
  must match the Orbit staging target.
- Runtime compatibility date, nodejs_compat and ASSETS binding match
  production, but staging output paths MUST differ (checkpoint 25):
  `dist-ssr-staging/server/entry.mjs` and `dist-ssr-staging/client`, instead
  of production `dist-ssr/server/entry.mjs` and `dist-ssr/client`.
  workers_dev=true, preview_urls=false. No custom domains, routes, zone
  bindings, cron or env overrides.
- Exactly ONE isolated staging D1, binding DB, name haber-site-staging
  with a non-placeholder valid UUID different from production D1, and
  worker/migrations as the schema source.
- Exactly one separate staging HERO R2 bucket haber-gorseller-staging so
  the legacy image read route never accesses production R2. New articles
  are still image-free.
- ONLY these non-secret vars: ORBIT_ISSUER must equal the known Orbit
  staging workers.dev origin, ORBIT_AUDIENCE=orbit-haber-staging and
  ORBIT_CLIENT_ID=orbit-haber-staging. No inline secret, legacy override,
  alternate public issuer or production audience.

Run npm run test:staging-config in local quality, PR quality and the
production workflow pre-migration tests. The 34 positive/negative checks
include a real production Wrangler config input, production D1 UUID,
live R2 bucket, custom domain, bad issuer/audience, duplicate DB,
missing R2, inline secret and standalone CLI failure cases. Deliberate
mutations removing the D1-ID, staging issuer and domain restrictions
made the tests RED. Restoring the restrictions made them GREEN.
GitHub Actions ordering tests require this suite before migrations.

The separate Orbit cross-repo staging test imports this real Haber
validator and asserts that the two source projects agree on the exact
Worker origin and client ID; reusing production D1 fails that check.

When and ONLY when the user authorizes actual external provisioning,
create a separate Haber staging Worker, D1 and R2 bucket, prepare the
approved staging config with its real, distinct D1 UUID, then perform
the read-only guard:

    node scripts/technology-staging-config-check.mjs --config=./wrangler.staging.jsonc

The approved staging JSONC should live at the repository root, with that
path explicitly supplied to BOTH the staging build and Wrangler. Wrangler
resolves relative `main` and `assets.directory` against the CONFIG file's
directory, not the shell's working directory; a `/tmp` config can pass the
structural validator and build but fail Wrangler bundling. Example LOCAL
only, with a previously reviewed root-level config and separately verified
isolated resource IDs:

    npm run build:staging -- --config=./wrangler.staging.jsonc
    npx wrangler deploy --dry-run --config=./wrangler.staging.jsonc

Do not run these against real remote resources without separate approval.
The operator must build staging SSR with staging-only canonical URLs and
noindex, and dry-run the exact isolated staging configuration. None of this grants permission to run a real deploy, remote D1
migration, secret setup, site-client creation, or live publish.

Real staging acceptance additionally requires staging-only sign-in,
robots noindex behavior, active and suspended real agent credentials,
four writer roles, human admin, historic URLs and recovery rehearsal.
A production SSR build is NOT evidence that staging canonical URLs and
indexing are isolated. No staging resources or real credentials exist yet.

Checkpoint 22 follow-up: the structural validator was also exercised
with the ACTUAL Cloudflare Wrangler SSR deploy bundler. A temporary
root-level JSONC file with the exact isolated Worker name, a clearly
synthetic staging D1 UUID, distinct staging R2 bucket, staging Orbit
issuer/audience/client and no custom domain was validated first by
the new script, then passed a Wrangler deploy --dry-run with that
temporary config. Wrangler explicitly listed D1 haber-site-staging,
R2 haber-gorseller-staging and audience orbit-haber-staging; it reported
--dry-run: exiting now. The synthetic JSONC file was removed. This
proves compilation/config compatibility ONLY; it does not demonstrate
real staging resources, agent credential acceptance or canonical/SEO
noindex behavior. No production or staging resource was created or modified.

## Checkpoint 23: isolated staging SEO and signed news permalinks

The real signed cross-repo staging read revealed that Haber's technology
API was returning PRODUCTION news URLs even when the request was signed
by the staging Orbit issuer for the staging audience. This was reproduced
RED in the true ES256 staging list/detail test, then fixed GREEN.

Now publication, list and detail URL construction is bound to the trusted
issuer AND audience: recognized production issuer + orbit-haber returns
https://haber.sametbasbug.dev; exact staging issuer +
orbit-haber-staging returns
https://haber-site-staging.samett33710.workers.dev. Unknown or crossed
pairs fail closed instead of returning a production URL. Direct D1 unit
fixtures that have neither binding retain the existing production default.
A mutation restoring the old production URL for staging fails RED.

The original public/robots.txt explicitly allowed crawling and listed
production sitemaps. Reusing it in staging would index duplicate stories.
The new explicit staging build command is:

    npm run build:staging -- --config=/path/to/approved/staging.jsonc

This command first runs the real staging config isolation validator,
rejecting missing or production configuration. It then builds the normal
SSR pipeline with the staging PUBLIC_SITE_URL, PUBLIC_NEWS_SITE_URL and
PUBLIC_HABER_STAGING=true. TechnologyLayout and BaseLayout set noindex
in their HTML metadata for the staging build. ONLY in the generated
dist-ssr/client files, robots.txt becomes Disallow: / and _headers gains
X-Robots-Tag: noindex, nofollow for static assets; the committed
production public/robots.txt is never edited.

The server middleware additionally sets noindex/nofollow X-Robots-Tag
on SSR responses after cache lookup (including cache hits). On staging
builds, it verifies the ACTUAL runtime Worker Orbit staging issuer and
audience before serving; invalid/missing bindings return 503 and no-store.
Normal production builds do not execute this branch.

22 staging SEO checks are included in local quality, PR checks and the
pre-migration CI workflow. A staging robots Allow: / mutation failed RED.
The actual isolated staging SSR build and Cloudflare Wrangler dry-run
passed using only synthetic, local staging D1/R2 config.

The local Worker was then started against separate temporary migrated
D1 state. Actual GET /, /hakkimizda/, /arsiv/, /robots.txt and
/sitemap-index.xml responded 200: canonical URLs and sitemap pointed
to staging, HTML had noindex metadata, SSR had X-Robots-Tag noindex,
and robots.txt disallowed all.

Afterwards a fresh NORMAL production SSR build was run on a separate
temporary local D1. GET /, /hakkimizda/, /arsiv/ still returned 200
with PRODUCTION canonical, index/follow metadata, no staging X-Robots-Tag;
production robots.txt still allowed crawling and listed the live sitemap.
All temporary HTTP servers, local D1 fixtures and synthetic configuration
were stopped/removed.

Robots directives are NOT security access control. Even if noindexed,
a publicly accessible staging Worker is publicly accessible. Do not
use real production news, identity credentials or private content in
staging. Real staging resources and real agent-account acceptance still
require separate user authorization, and no remote resources were changed.

Checkpoint 23 additional runtime fail-closed proof: a staging SSR build
was repeated with the safe synthetic config, but a SECOND local config
was deliberately given the WRONG audience orbit-haber. The standalone
staging-config validator rejected it. Launching the local Worker only
with that deliberately invalid synthetic config (no remote D1 and no
deployment) produced HTTP 503 on /, /hakkimizda/ and /arsiv/, with
no-store and X-Robots-Tag noindex headers on each response. This proves
the Worker runtime guard is independent of the pre-deployment guard.
All temporary files and local Worker were stopped/deleted afterwards.

## Checkpoint 24: prevent hidden production resource bindings in staging JSONC

A source-level negative probe found SIX distinct Wrangler staging configurations
which the checkpoint 22 guard incorrectly ACCEPTED, despite extra bindings:
a LIVE D1 ID in preview_database_id, the LIVE R2 name as
preview_bucket_name, a service binding to production Haber, an extra KV
namespace, a custom assets setting and an unexpected account_id. The
guard checked the primary binding IDs but not the full nested objects or
all top-level resource bindings.

The new fail-closed policy now explicitly allowlists ALL staging Wrangler
top-level fields, and every allowed D1, R2 and assets nested field. Only
the minimum SSR Worker, isolated D1/R2 and Orbit identity declarations
are permitted. New service, KV, queue, namespace, preview D1/R2,
custom assets, cross-account or arbitrary observability/unsafe options
cannot be silently added. Compatibility flags must match the approved
production runtime list exactly, without duplicates or extra flags.
Any future legitimate change to this minimal schema needs conscious
review and an updated regression test first. This is intentional;
the staging guard must not automatically accept new Wrangler features.

49 positive and negative assertions now cover these fields, real
production IDs used as sneaky preview references, extra Worker services,
namespace, account scope, asset handling and the actual CLI invocation
with a production service binding. Three deliberate rule removals were
verified RED, then restored GREEN: top-level binding allowlist,
D1 nested field allowlist and R2 nested field allowlist.

A separate LOCAL Wrangler staging bundle was rebuilt using a synthetic
staging config with the stricter validator. Against fully migrated
isolated local D1, real HTTP probes showed noindex on all of:
robots.txt, orbit-actions.json, favicon.svg, generated Astro CSS,
sitemap-index.xml, sitemap-0.xml, home, about and a missing story 404.
The FIRST quick static probe lacked D1 migrations and sitemap was 404;
the complete migrated D1 run verified its 200 status and staging URLs.
This is evidence of real Cloudflare local Worker/asset behavior, NOT
evidence that live staging resources exist or are safe to provision.

The validator compares with the checked-in production Wrangler resource
IDs, not with authenticated live Cloudflare resource inventory. A
release operator must independently verify the real production/staging
account and D1/R2 identities before any authorized remote migration
or deploy; passing the local validator is not proof of that inventory.

Checkpoint 24 additional build-artifact release safety: before this
correction, BOTH Astro configurations would accept the combination
PUBLIC_HABER_STAGING=true and the production canonical Haber origins.
This is a real risk: a future CI/shell environment variable could cause
the live Haber site or its static rollback artifact to be built with
staging noindex metadata while deployed at the production domain.

The SSR Astro config now checks the exact tuple of
PUBLIC_HABER_STAGING, PUBLIC_SITE_URL and PUBLIC_NEWS_SITE_URL before
bundling: staging=true requires both URLs to equal the dedicated
haber-site-staging workers.dev origin; a normal production build must
have both URLs set to (or default to) https://haber.sametbasbug.dev.
The regular static Astro config refuses a staging build flag and any
non-production canonical/news site URL. The staging build script already
sets the exact stage tuple and remains supported.

Both GitHub production deploy build steps and both PR quality build
steps explicitly set PUBLIC_HABER_STAGING=false. The production deploy
ordering regression tests reject removing or reversing that flag, or
changing the site's canonical URL on either build step. Nine real
Astro config import scenarios are checked in test:staging-seo:
legitimate production/static/staging combinations pass and crossed
flag/canonical combinations fail before bundling. Removing the
SSR or static source-level guard deliberately caused RED; restoring
it returned the tests to GREEN.

These are build-time guards, not replacements for production-only
Cloudflare D1/R2 bindings, the release-commit independent backup gate,
or separate staging authorization.

## Checkpoint 25: physical staging/production build artifact isolation

A REAL local negative probe exposed a remaining deployment hazard despite
checkpoint 24's strict build flags: a completed `npm run build:staging`
placed the STAGING bundle inside the SAME `dist-ssr/` directory used by the
PRODUCTION Wrangler config. `npx wrangler deploy --dry-run --config
wrangler.ssr.jsonc` then SUCCEEDED and prepared the stage noindex/Disallow
assets alongside production D1/R2 bindings. No live deployment occurred.

The actual SSR Astro config now uses separate output directories, selected
at build time: staging builds to `dist-ssr-staging/`, production builds to
`dist-ssr/`. The staging JSONC validator requires its own `main` and
`assets.directory` to point to staging output and rejects the production
paths. `build:staging` finalizes robots.txt and `_headers` ONLY inside the
staging output. The shared production main/binding config is unchanged.
Both output directories are ignored by Git. Orbit's local cross-repository
staging test fixture follows the same contract; the Orbit runtime API did
not change.

Actual local Wrangler evidence with clearly synthetic staging D1 UUID:
- With ONLY the staging bundle, the validated staging config passed a real
  Wrangler dry-run, binding staging D1/R2 and stage audience. The raw
  production Wrangler dry-run now FAILED because its distinct production
  entry file did not exist, instead of silently packaging staging files.
- After a separate production SSR build, both outputs coexisted. The
  staging entry and robots SHA-256 hashes were unchanged; production robots
  still said `Allow: /` while staging said `Disallow: /`. Production
  Wrangler dry-run succeeded with the actual production bindings, but ONLY
  its own production artifact. Both tests used `--dry-run`, no deployment.
- With the separated staging entry, a NEW fully migrated local Wrangler
  D1 and real local `wrangler dev` HTTP responded 200 for `/`,
  `/robots.txt`, `/orbit-actions.json` and `/sitemap-index.xml`; an unknown
  story returned 404. All five carried `X-Robots-Tag: noindex, nofollow`;
  home contained the stage canonical origin and robots disallowed `/`.
  Local server and D1 were removed afterwards.
- 51 staging config and 32 staging SEO regression tests pass. The latter
  imports real Astro configs and asserts their concrete output directories.
  Deliberately removing the Astro staging output distinction caused RED,
  then restore GREEN; weakening the staging Wrangler entry check also
  caused RED, then restore GREEN.

Operational rule: do not alter a staging config to point at `dist-ssr/` or
copy a staging build into the production output. Continue to use the
explicit per-environment Wrangler config even when dry-running. Artifact
isolation does NOT authorize remote provisioning, real agent credentials,
production D1 exports, merges, deploys or staging/production data writes.

## Checkpoint 27: approved staging resource provisioning (16 November 2026)

The owner explicitly approved setting up isolated staging infrastructure,
not production deployment or remote staging migrations/test writes. Cloudflare
account inventory was independently read BEFORE creation, then the following
resources were created in that same account and independently re-read:

- Worker record `haber-site-staging`: created **without a deployed version**,
  with workers.dev routing disabled and Preview URLs disabled. The future
  HTTPS origin is `https://haber-site-staging.samett33710.workers.dev`.
  It is not currently a functioning public staging service.
- D1 database `haber-site-staging`: the verified UUID is bound exclusively in
  the new root `wrangler.staging.jsonc`. It is different from production Haber
  D1 and Orbit staging D1. **No migrations, seed data or SQL writes** ran.
- R2 bucket `haber-gorseller-staging`: separate from production `haber-gorseller`;
  no legacy images or other objects were copied/written.

The committed staging Wrangler file binds ONLY those staging resources, uses
`dist-ssr-staging` outputs, staging Orbit issuer/client, workers.dev, and has
NO custom domain, cron, secret or production service binding. The real Cloudflare
Worker record is dormant until a separately authorized stage deployment.

An additional real security regression was demonstrated **before** hardening:
replacing the staging D1 UUID with the existing **Orbit staging D1 UUID** was
accepted by the former config validator. Since a stage migration could then
write into Orbit's own D1, the validator now pins the actual independently
provisioned Haber staging D1 UUID. The regression deliberately fails for the
Orbit stage UUID or an arbitrary valid UUID, and the verified Haber stage
config passes. Future intentional D1 replacement requires review, an updated
pin, and independent Cloudflare account verification.

The real staging config passed the isolation CLI and 54 configuration cases.
`npm run build:staging -- --config=./wrangler.staging.jsonc` and the real
`npx wrangler deploy --dry-run --config=./wrangler.staging.jsonc` passed with
only staging bindings; 32 SEO isolation tests also passed. Dry-run did not
upload/deploy the Worker. The Orbit signed cross-repo fixture was aligned to
the actual stage D1 identity; in-memory ES256 tests and Orbit check passed.

Still NOT authorized or performed: live staging Worker deployment, enabling
its public workers.dev route, D1 migrations or historic/test data writes,
credential/secret provision, or registration of the `orbit-haber-staging` client
in Orbit's real staging D1. A read-only count verified that this client was
not yet registered. `ORBIT_HABER_STAGING_ORIGIN` intentionally remains unset
in the deployed Orbit staging Worker. Register the site client only via the
approved identity flow with its own protected client secret, as
`environment=development` with correct scope and redirect/actions/catalog
URLs; then explicitly authorize staged deployment and acceptance tests.
Never re-use production Haber credentials or databases in staging.

## Checkpoint 28: isolated live staging deployment and 580 URL acceptance (16 November 2026)

The owner broadened authorization to staging deploy, remote migrations, test
records and coordinated release work. **Production was NOT touched:** the
required signed real-agent staging acceptance and independent production D1
backup gates are still not satisfied.

- The verified Haber staging D1 first received real migrations **0001-0011**
  through the explicit staging Wrangler config. The 0012-0016 files were
  temporarily moved *within the same local volume* for this intentional
  two-phase migration and restored in `finally`; there are no missing files.
  An initial cross-device temporary move failed before any migrations and
  was retried with same-volume cleanup.
- The Git archive of exactly **580 real historical Markdown records** was
  converted with `worker/tools/migrate-archive.mjs` and imported only into
  `haber-site-staging` D1. Read-only verification: 580 published articles,
  590 source rows, 11 migrations. Temporary SQL file removed immediately.
- The staging D1 was seeded with **staging-only unlinked Hemera and Selene
  publisher sponsor placeholders**. These are deliberately NOT live Orbit
  pairwise subjects and must be replaced through real authenticated staging
  identity setup before claiming a true writer/admin authorization test.
  Actual migrations **0012-0016** then succeeded, producing 16 recorded
  migrations, 580 legacy published articles, four permitted staging writer
  rows and one inactive-in-practice placeholder admin row. No fake story was
  ever written to production or even published to staging.
- Built with `npm run build:staging -- --config=./wrangler.staging.jsonc`,
  validated the isolation guard and performed a real Wrangler dry-run; then
  DEPLOYED explicitly with `npx wrangler deploy --config=./wrangler.staging.jsonc`.
  Public staging URL is now:
  `https://haber-site-staging.samett33710.workers.dev`.
  Site serves HTTP 200 homepage, archive, about page, robots, action
  catalog and sitemap; unknown story 404. All tested responses have
  `X-Robots-Tag: noindex, nofollow` and robots Disallow `/`.
- An independent 12-way bounded live HTTP check of ALL 580 exact archived
  Markdown filename permalinks verified **580/580 HTTP 200**, staging
  canonical in each body and `X-Robots-Tag: noindex` on each response,
  zero failures.
- Orbit staging client registration remains **BLOCKED**: attempts to use
  credential/Keychain material via an automation tool hit a security control,
  so no raw secret was printed or stored. The supported `POST /v1/site-clients`
  route requires a `platform_owner` logged-in session and CSRF. The user's
  existing Chrome staging Orbit session redirected to the Google sign-in
  page (no authenticated sponsor session). Never bypass the platform-owner
  gate or invent a real pairwise subject. `orbit-haber-staging` remains
  unregistered, and `ORBIT_HABER_STAGING_ORIGIN` remains intentionally unset.
- Therefore **live signed Orbit-to-Haber read/author-write acceptance is NOT
  complete**, nor are real browser admin acceptance and production release.
  The synthetic local two-repo ES256 tests from previous checkpoints remain
  valid but are not a substitute. Next authorized step requires staging Orbit
  platform-owner login and legitimate client registration, secure credential
  storage, replacing synthetic sponsor placeholders with actual stage pairwise
  subject, and then stage-only Orbit target deploy and real agent acceptance.

## Checkpoint 33: real isolated staging D1 backup and restore rehearsal (16 November 2026)

User-authorized staging recovery trial completed WITHOUT accessing production
data or credentials. Executed Wrangler D1 SQL export with the exact
`wrangler.staging.jsonc` and --remote, into a private random temporary
directory. Export measured **3,105,966 bytes** (SHA-256
`3ddcb945b7e5adac2a72cc447cefab46d6fc29dacb065f860b6f65bba4b302e4`).
Imported it to a **new isolated local D1 persistence path**, not an existing
database. No migration command or data deletion was run against a remote DB.

Independent local restore and queries verified:
- Published legacy records: exactly **580**.
- Article-source relations: exactly **590**.
- Preserved D1 migration records: exactly **16**.
- Permitted staging publisher rows: 4; staging admin rows: 1. These
  remain unlinked test placeholders, NOT genuine Orbit grants.
- SQLite `PRAGMA quick_check`: **ok**.
- SQLite `PRAGMA foreign_key_check`: **0 violations**.

The export, local database, result logs, and scratch folder were deleted
via an EXIT cleanup trap in the same command. No backup artifact was left
on the Mac mini, no SQL appeared in assistant output or version control.
This confirms the staging schema can round-trip through D1's native SQL
export/restore and does NOT satisfy production's independent private
encrypted full backup, signed attestation, fresh Time Travel bookmark or
actual production restore gate.

Orbit staging has registered the genuine `orbit-haber-staging` client,
but its confidential OAuth client secret is NOT aligned to the Haber
staging Worker; previous security policy denied transferring that value.
Orbit feature code now includes owner-only CSRF-protected client-secret
rotation with 379 passing verify tests, shipped ONLY to Orbit staging.
Actual secret sync, real OAuth token exchange, true pairwise publishers,
signed two-Worker acceptance, production backup and production release
remain outstanding.

### Repeatable staging-only export/restore command

The one-time checkpoint 33 rehearsal now also has a retained, opt-in
operator command:

```sh
npm run staging:restore-rehearsal
```

`scripts/technology-staging-restore-rehearsal.mjs` first verifies the
**actual** staging Wrangler file against the production configuration
using the existing 54-case resource allowlist. It accepts no dynamic
CLI arguments, performs exactly one remote staging D1 **read/export**,
and imports SQL only to a fresh `--local --persist-to` directory.
It requires 580 published legacy articles, at least 590 source rows,
16 recorded migrations, minimum staging writer/admin records, successful
`PRAGMA quick_check`, and zero foreign-key violations. The full export,
local restoration, and diagnostic files are removed in a `finally`
block. Only counts, byte length and SHA-256 are printed.

The command is NOT automatic inside `npm run quality` because it
accesses an actual Cloudflare database. However
`npm run test:staging-restore-safety` is part of the local quality
gate: it checks fail-closed rejection of arbitrary config/production
arguments, stage-only export and local-only restore contract, cleanup,
and separation from the genuine production encrypted-backup attestation.
First live run reproduced the successful 3,105,966-byte staging export
and isolated 580/590/16 restore with no temporary files retained.

## Checkpoint 34: staging OIDC Worker-to-Worker transport (16 November 2026)

The editorial redesign accidentally omitted the shared `OturumDugmesi`
component; the original session-aware, SameSite-Lax, CSRF-checked POST
entry point remained available on the server but no visitor could invoke
it. Reused that existing component in the masthead and mapped the legacy
theme variables to the newspaper tokens. At 320 CSS px the date, account
button and dark-mode control fit inside the gutters with no horizontal
overflow. The login form remains POST with `data-astro-reload`; there is
no new cookie implementation or unauthenticated account shortcut.

An actual user-browser login attempt then exposed a second error:
`POST /giris/orbit` returned a **blank 404** with a same-origin Origin
header, while `GET /giris/orbit` returned the correct 405. All other
staging POST endpoints continued to return their expected 303/401/410,
proving this was not generic method routing. A real isolated local
Wrangler Worker with a **fake test-only** secret returned the expected
303 for the exact POST. Direct external requests to Orbit staging OIDC
discovery returned 200.

Root cause: Workers on the same account's `workers.dev` Cloudflare
zone cannot use an ordinary `fetch` from one Worker to another. A
temporary `assets.run_worker_first=true` experiment did not resolve
the issue and was **reverted**. The supported fix is a staging-only
Cloudflare **Service Binding** to the known
`orbit-v6-staging` Worker. The config validator now demands exactly
one `ORBIT_STAGING` binding to that precise name, rejecting production,
arbitrary and additional bindings (59 positive/negative tests).
Production Wrangler is unchanged.

`orbitHttpForEnvironment` accepts only the exact staging issuer and
`orbit-haber-staging` audience, fails closed if its binding is absent,
and refuses to send even discovery or token requests to a different
origin. The generic OIDC client accepts an injected transport; the
production issuer continues to use ordinary public `fetch`. Three
executable tests cover missing binding, off-origin denial, actual
discovery/token exchange using a synthetic service and non-staging
behaviour.

Real stage-only Worker build, Wrangler dry-run and deployment succeeded.
**Remote HTTP after deployment:**
- GET `/giris/orbit` => 405.
- Same-origin POST `/giris/orbit` => **303**, Location hostname
  `orbit-v6-staging.samett33710.workers.dev`, path
  `/v1/oauth/authorize`, and the expected state cookie.
- Cross-origin POST `/giris/orbit` => **403** (origin CSRF protection).
- All responses from the routed staging paths remain noindex.

**Still blocked:** Haber staging's existing OAuth client secret does not
match the registered Orbit staging client. Thus the POST token exchange
will reject the client until a legitimate, safely controlled rotation and
Worker secret provision. Later-stage JWKS retrieval for action signature
verification and the reciprocal Orbit->Haber staging action calls also
require controlled same-account Worker networking; do not claim full
agent E2E based only on login 303. No production Worker, domain, R2, D1
or GitHub release was changed.

## Checkpoint 35: strict staging ES256/JWKS service binding acceptance (16 November 2026)

With Haber->Orbit staging discovery already proven in checkpoint 34, this
checkpoint closes the **independent** ES256 verification path. The shared
`worker/src/identity.ts` authenticator previously loaded
`/.well-known/openid-configuration` and the same-origin JWKS using global
`fetch`. On this Cloudflare account's workers.dev zone, that produced a
same-zone Worker subrequest error even when the public issuer URL returned
200 to a browser.

`worker/src/orbit-http.ts` now owns a single exact staging transport policy:
only `ORBIT_ISSUER=https://orbit-v6-staging.samett33710.workers.dev`,
`orbit-haber-staging` client/audience and the declared
`ORBIT_STAGING -> orbit-v6-staging` Service Binding can access JWKS.
Every other origin or missing binding fails closed; production still uses
ordinary public `fetch`. The existing `src/server/orbit.ts` login
transport reexports this same guard instead of carrying a competing copy.

The shared verifier accepts a bounded HTTP transport argument for discovery
and JWKS without weakening ES256, `kid`, issuer, audience, expiration,
actor or operation validation. The transport is supplied in the human ID
token callback, legacy HTTP identity path and the signed site-action
endpoint. JWKS responses retain existing size and timeout limits. A
missing service binding now returns deliberate HTTP **503** before any
D1 authorization lookup, rather than an uncaught exception or public
fetch fallback. Unknown signing keys force a JWKS refresh as before.

Regression tests use an in-memory **synthetic** P-256 signing key:
proper short-lived agent action and human ID token succeed; wrong audience
and action-as-ID-token fail; missing service and mismatched staging
configuration fail closed. The test set is part of `npm run quality`.

Live staging build, Wrangler dry-run and deploy succeeded, Haber staging
version `db2c42f2-d19a-4ea0-bea6-cd4fb65e4936`. A real HTTPS POST
to the actual staging `/api/orbit-eylem` with a freshly generated,
cryptographically signed but **unregistered synthetic key** and a
read-only operation returned HTTP **401** and specifically
`token bilinmeyen bir anahtarla imzalanmış`. This proves the deployed
Worker obtained Orbit's real stage JWKS and correctly rejected a key
not in that set; otherwise discovery would have failed with 503. The
synthetic token and private signing key were created only in memory, not
printed or saved. It carried no real identity or production credential;
no article or D1 row was written.

The Orbit->Haber side is also prepared with a stage-only reverse binding
`HABER_STAGING -> haber-site-staging` and typed, fail-closed transport,
but the `ORBIT_HABER_STAGING_ORIGIN` variable deliberately remains
unset until the confidential OAuth client is legitimately paired and the
real owner consent is exercised. Existing registered client and stage D1
are untouched. Local cross-repo ES256 integration succeeds with synthetic
fixtures, **not** actual credential acceptance. The two staging Workers
were deployed independently; neither production Worker was deployed.

Blocking gates: securely provision a matching Haber stage OAuth client
secret and rotate the existing Orbit stage client's digest through the
normal owner+CSRF control; perform real Google consent and grant/pairwise
verification; then explicitly enable fixed stage Orbit->Haber origin and
run genuine bearer read and four-publisher/admin checks. The prior
platform security rejection of secret transfer must not be bypassed.
Production backup and migration attestation remain separate open gates.

## Checkpoint 36: real Orbit owner consent, safe OAuth error, full HTTP archive gate (16 Nov 2026)

The existing Orbit staging platform-owner Chrome session completed the
Haber staging consent screen with only openid/profile scopes. Orbit
returned a real one-time authorization code to the Haber staging
callback, but the confidential token exchange failed. This confirms
the OAuth authorization side works; it DOES NOT prove the client
secret matches, ID token verification works, a Haber session exists
or any real agent has authorization. No OAuth code, token, pairwise
subject or secret was printed, saved or copied to a repository.

Aggregate-only, read-only Cloudflare API query against Orbit staging
D1 378e09e4-23e9-4112-abb8-90152a302502 found exactly:
1 active orbit-haber-staging site client, 1 unrevoked client grant,
0 grants with agent_access_at enabled, and 1 recent authorization
code. No row identifiers, secrets, code digests or private data
were returned. Consent survived the token exchange failure, but
AGENT ACCESS IS STILL CLOSED.

The failure exposed a UX/security bug: callback errors were unstyled
raw HTML while the address bar retained a one-use authorization
code and state. The callback now redirects HTTP 303 to the allowlisted
non-sensitive /giris/hata/?tur=... route on EVERY error, deletes the
PKCE-flow cookie, and sets private/no-store, noindex and
Referrer-Policy no-referrer. The dedicated Astro error page uses
TechnologyLayout, editorial typography and two normal navigation
links, returns the correct 400/401/502/503 status and never displays
the incoming code/state or upstream token response body. Callback
logging no longer includes upstream free-form error strings.
The browser's previously sensitive callback history entry was
cleared locally. Three new safety regressions are in quality.
Stage Worker version 5f4be92b-5bd7-4c2e-adbf-d63f2db4ec9c passed
real HTTP 303->400/502, cookie clearing, noindex and no-referrer;
Chrome at 320px showed no horizontal overflow.

A new opt-in, READ-ONLY npm command preflight:live-permalinks GETs
exactly the 580 tracked public archive URLs on BOTH fixed production
and staging origins (1160 checks), validates HTTP200, exact original
permalink and canonical for each site, bounded-stream HTML size,
staging header+meta noindex, and production indexability. It
accepts no caller-supplied URL or host, does not access D1 directly,
and is intentionally NOT in the default quality gate because it
makes 1160 remote requests. Four local safety tests ARE included.
Real HTTP checks passed twice: production 580/580; staging 580/580.
No published article, production Worker, D1, R2 or private backup
was changed.

### Remaining hard OAuth credential-pairing gate

The two old client secret values cannot safely be recovered:
Haber staging's Worker secret is intentionally write-only and
Orbit staging stores only a peppered digest. Never circumvent the
previous platform prohibition on tool-mediated secret transfer.
A supported, user-mediated owner workflow is to generate a fresh,
high-entropy secret in a secure password manager; deploy it ONLY
to haber-site-staging as ORBIT_CLIENT_SECRET using the official
Cloudflare Workers Settings > Variables and Secrets interface;
THEN rotate the existing orbit-haber-staging registration via
Orbit staging's platform_owner + CSRF-protected
POST /v1/site-clients/orbit-haber-staging/rotate-secret with that
same value. Do not put the secret in chat, a terminal command or
history, Git, telemetry, Task Capsule or a test fixture.
No such real secret provisioning or rotation was done here.

Only after a successful fresh OAuth code-to-token exchange and a
real verified pairwise Haber session should the fixed, isolated
Orbit-to-Haber staging origin be enabled, stage agent_access
explicitly approved and real signed guest reads / writer grants /
admin checks performed. Production full encrypted D1 backup,
independent restore and release attestation remain blocked.

## Checkpoint 37: owner-operated stage secret UI and CI regression parity

Orbit staging now includes a first-party client-secret
recovery form under /dashboard/platform/ for platform_owner
on the exact orbit-v6-staging.samett33710.workers.dev host.
The form is hidden on production, localhost and for normal
members. It handles only the EXISTING orbit-haber-staging
client and uses the existing owner-session/CSRF protected
rotation API over same-origin HTTPS POST. It requires an
explicit confirmation that the same newly generated secret
was ALREADY deployed to the haber-site-staging Worker via
the official Cloudflare Variables and Secrets interface.
The form clears its password input, never persists it
in browser storage, and never displays it in a URL, log,
response or notification. Four local tests guard host/role
isolation, input checks, exact endpoint, and no exposure.
Actual stage owner browser showed the form on desktop
and at 320px with no horizontal overflow. No actual
client secret was entered, generated, copied or rotated.
The token exchange remains BLOCKED until the authorized
human-owned two-step process is completed.

Haber production deployment uses an explicit pre-migration
test list separate from npm run quality. Newer safeguards
had not been copied into that independent list, leaving
a gap ahead of forward-only D1 migrations. The workflow
now explicitly requires six LOCAL security test scripts
before migration: editorial design, OIDC service
transport, OAuth callback errors, ES256 JWKS, stage D1
restore safety, and live permalink probe contract tests.
The actual 1160-request public HTTP probe and remote stage
D1 export/restore remain deliberately opt-in and do not
run in production pre-migration CI. Mutation tests verify
that removing or commenting out any of the six gates
BLOCKS release, and also reject accidental remote-probe
injection. Existing independent encrypted production D1
backup attestation and Time Travel checks remain required.

No CI workflow actually ran on GitHub, no production D1
migration or production Worker deployment occurred.

## Checkpoint 38: genuine staging E2E is mandatory before production migrations

The forward-only production D1 migration now requires TWO distinct, fresh,
release-commit-bound operator attestations BEFORE any production D1 write:
the independent encrypted full production D1 SQL export and restore proof,
AND a REAL Haber+Orbit staging signed-agent E2E acceptance. Both steps
use the existing fail-closed backup_required condition. The first run on
a new main merge may legitimately block, requiring the human to confirm
the actual release SHA and rerun. No-migration maintenance releases skip
the human migration-only attestations, but still run local safety tests.

A genuine staging acceptance requires an actual Orbit authorization-code
exchange into a verified Haber staging session with the correct pairwise
identity; explicit owner grant of agent access; a REAL Orbit-signed
guest-agent Haber read across the two staging Workers; denied unsigned
requests, wrong audience and unapproved writes; verification of the
four authorizing publisher roles and one site administrator; stage
noindex, and proof that production was never modified. A synthetic
ES256 unit test or public HTTP 200 is NOT sufficient.

Only after all checks have actually passed, the authorized human retains
a PRIVATE and fully REDACTED checklist JSON outside Git, CI and chat.
The exact schema has:
- schema: fixed text haber-staging-e2e-v1
- releaseSha: the real target main SHA, 40 lowercase hex characters
- haberWorkerVersion, orbitWorkerVersion: verified staging deployed UUIDs
- verifiedAt: UTC, format YYYY-MM-DDTHH:mm:ssZ
- checks: precisely these boolean keys, all true ONLY after observing
  the real outcome:
  ownerConsentRecorded, oauthCodeExchangedForTokens,
  pairwiseHaberSessionVerified, ownerAgentAccessExplicitlyEnabled,
  realOrbitSignedGuestReadSucceeded, unsignedReadRejected,
  wrongAudienceRejected, unapprovedWriteRejected,
  fourPublishersStageAuthorizationsVerified,
  administratorStageAuthorizationVerified, stagingNoindexVerified,
  noProductionWrites.

No subject, account ID, grant, authorization code, bearer, client
secret, cookie or personal data belongs in the report. After TRUE
staging acceptance, the operator can run
npm run preflight:staging-e2e-report with the private JSON on stdin.
This local-only script rejects incomplete, false, extra or
unredacted fields and prints ONLY a deterministic SHA-256 digest,
without saving or displaying the report itself.

The operator then sets THREE GitHub production environment variables:
HABER_STAGING_E2E_VERIFIED_RELEASE_SHA = exact release SHA;
HABER_STAGING_E2E_REPORT_SHA256 = local digest;
HABER_STAGING_E2E_VERIFIED_AT_UTC = actual UTC verification time.
The migration must begin within three hours of that verification.
The release gate rejects missing, stale, future or wrong-SHA claims.
Never set or copy real credentials into these variables.

This is an OPERATOR ATTESTATION, not remote cryptographic proof:
a checksum of a self-reported checklist does not independently
establish that real OAuth or signed agent calls took place. The
authorized human must actually verify the real staging behavior
and privately retain the evidence. Never create a synthetic passing
report or reuse it after a code, role or Worker version change.

CURRENT: the confidential stage client secret is still mismatched,
owner token exchange and agent-access acceptance have NOT passed,
and no actual operator report or GitHub attestation was generated.
Production main, Worker, D1 and R2 remain unchanged.

### Live read-only validation and exact-release boundary (checkpoint 38)

A fresh Cloudflare connector SELECT of ONLY aggregate migration
metadata for production Haber D1 confirmed 11 migrations applied,
latest 0011_article_withdrawals.sql. Thus the pending
technology 0012-0016 migration is real and BOTH human gates will
be triggered on its production transition. No production article,
identity or secret values were queried.

A nine-route public-only HTTP snapshot confirmed both homepages
return 200; staging archive /arsiv/ returns 200 and production
/arsiv/ remains 404 under the deliberately old live Worker;
both unknown article URLs return 404; both robots.txt return 200,
and Haber staging has noindex and Disallow-all while production
remains indexable. Orbit staging homepage also returns 200 and
noindex. The production archive 404 is an expected pre-cutover
version difference, not a production outage; the original 580
article permalinks were separately verified 580/580 in CP36.

For an honest staging E2E attestation, the operator must verify
that the staged Haber and Orbit Worker versions correspond to
the actual candidate release source, including any relevant
post-merge changes. Merely writing the new main SHA into a
previous feature-head report is NOT acceptable. If the main
merge commit differs, deploy the intended code to isolated
staging and repeat the real owner and agent checks before
attesting that exact release. Production itself must remain
untouched until both acceptance and independent backup gates
are genuinely complete.

## Checkpoint 39: exact staged restore checks and stage-only signed-action destination

The isolated staging D1 full SQL export and offline local restore
was performed successfully. This is STAGING ONLY and does not meet
the separate encrypted production D1 backup requirement. SQL and
temporary SQLite files were deleted.

Previously 580 articles and 16 migration rows could pass the staged
restore check even if the 580 public article slugs or migration file
names were different. Now every restored published legacy slug is
compared against the 580 source-controlled Markdown names, and all
16 recorded migration names against worker/migrations. Each published
historical article must have a source; zero orphaned source records
are allowed. New negative tests substitute a slug while preserving
580 rows, replace or duplicate migration names while preserving 16
rows and introduce missing/orphaned sources; all are rejected.

Real staging restore results: 580/580 original public URLs, 16/16
original migration names, 590 source rows without missing/orphaned
sources, 4 active publishers, 1 admin, SQLite quick_check OK and
zero foreign key violations. Cloudflare plugin independently
confirmed via read-only remote aggregate queries: staging 580/590/16
with 4 writers and 1 admin, and production 580/590/11.
No private SQL was displayed or kept on the Mac.

An additional Orbit transport isolation flaw was fixed: when a
registered stage client record's catalog or action endpoint was
changed to production, the generic public fetch path could accept
it as another connected-site target. For the exact registered
orbit-haber-staging client, all catalog and signed-action requests
must now target ONLY the isolated Haber staging Worker and paths
/orbit-actions.json or /api/orbit-eylem, without query/hash.
Production URLs, arbitrary hosts, unsupported paths and redirects
are rejected before network access or cached-catalog use.
All unrelated connected sites retain their existing fetch behavior.

Orbit full verify (368 backend + 11 other tests, 856 browser
assertions) and cross-repo synthetic signed ES256 integration
passed. Staging Worker deployment
42313e66-65a6-4bad-bc6f-76a32dea61b5 and real staging
HTTP verification passed. Haber staging runtime was not redeployed
because only local restore/CI scripts and docs changed.

The real Orbit owner dashboard shows the active saved Equinox
Haber Staging site grant and its existing Ajan erişimini aç
control. This permission has not been enabled; the real
confidential OAuth client pairing is still blocked pending the
user-managed Cloudflare + Orbit stage two-step secret rotation.
No production database backup or deployment was made.

## Checkpoint 40: dedicated encrypted R2 backup channel, owner-held recovery key

Cloudflare's official connected plugin provisioned the new PRIVATE R2
bucket haber-d1-private-backups in EEUR. A separate Cloudflare read-only
verification confirmed that the managed r2.dev endpoint is DISABLED,
there are ZERO custom domains, and the bucket contains ZERO objects.
A synthetic R2 object was uploaded, retrieved and byte-compared using
the official cf CLI because the Cloudflare connector cannot stream a
local binary encrypted file. The synthetic object was removed afterward.

The local-only code now includes:
- technology-private-backup-crypto.mjs: AES-256-GCM authenticated binary
  envelope HAB1 with a fresh random 96-bit nonce and an authenticated
  environment-specific context. Modification, wrong key, truncated data
  or changed authentication tag is rejected.
- technology-production-backup.mjs: an explicitly opt-in read-only
  production D1 export, strictly pinned to the existing Haber production
  D1 UUID e2ebdbbc-9fcc-4f73-b7f2-215b87307bab and separate PRIVATE
  R2 bucket. It first requires an existing human-managed 32-byte
  encryption key; never generates or rotates a credential on behalf of
  the operator. Only after the key passes the preflight will it
  run the D1 export to a mode-0700 ephemeral directory, validate all
  historical slugs, source records, SQLite integrity and migration
  history, encrypt with the operator's Keychain key, upload only the
  ciphertext, retrieve the R2 object, verify ciphertext SHA-256,
  decrypt locally and verify the SQL SHA-256 and independently restored
  SQL content. Temporary plaintext, encrypted scratch files and local
  restored SQL are removed even when verification fails. CI and Git
  contain no backup key, raw SQL or production row data.
- Both private crypto and export workflow have synthetic red/green
  and fail-closed tests in local quality and pre-migration CI. The real
  opt-in script never runs as part of CI or quality.

Actual CP40 run: production D1 read-only export and its private offline
integrity checker completed, but credential provisioning was stopped
at the Keychain stage before ciphertext upload. The noninteractive
macOS Keychain CLI initially created an EMPTY password item instead
of reading a safe input; that empty item was deleted, and ALL temporary
production SQL/database files were cleaned. A subsequent platform
security restriction blocked another attempt at low-level Keychain
secret transfer. The tool does NOT circumvent this through a different
CLI, API, encoding, Python bridge or browser. The implementation was
revised to require a PREEXISTING operator-owned key BEFORE any production
D1 read. The missing-key real CLI probe now fails with exit 1 without
exporting again. No real encrypted backup object was uploaded.
The production backup release attestation is STILL BLOCKED.

Human operator workflow when ready:
1. Privately generate a NEW 32-byte uniformly random key, represented as
   64 lowercase hexadecimal characters. Do not send it in chat, terminal
   history, CI, environment variables or any agent tool request.
2. Through a trusted INTERACTIVE, non-automated macOS Keychain interface
   on the Mac mini, provision a generic password item with account
   equinox-haber, service
   equinox-haber-production-d1-backup-aes256gcm-v1,
   and password equal to that key.
3. Escrow an independent copy of the recovery key in the owner's
   password manager or separate protected recovery vault BEFORE treating
   any backup as disaster-recoverable. A key existing solely on the
   Mac mini does NOT survive loss of that Mac.
4. The operator, not an agent relaying key material, runs
   npm run backup:production:encrypted in the Haber project.
   The script fetches/decrypts and independently verifies its own
   encrypted R2 copy before reporting backup metadata.
5. Independently retain another encrypted copy OUTSIDE the same
   Cloudflare account and rehearse a restore with the escrowed key.
   A private R2 bucket in the SAME Cloudflare account protects against
   D1 storage loss but is not in itself fully independent from account
   compromise or Cloudflare account deletion.
6. ONLY after real durable, independently recoverable encrypted backup,
   owner acceptance of the actual release commit, and genuine Orbit/Haber
   signed-agent staging acceptance should the two human migration
   attestations be configured. Do not set any GitHub production
   attestation based solely on CP40 crypto tests or the empty R2 bucket.

No existing production Worker, D1 schema, R2 assets, main branch,
GitHub environment variables, or secret was changed in this checkpoint.

## Checkpoint 41: real R2 encrypted rehearsal and independent offline verifier

Optional command: npm run preflight:backup-r2-synthetic

Only 580 PUBLIC historical slugs, 590 SYNTHETIC sources, 11 genuine
migration names and an ephemeral TEST encryption key are used. The
test generated private HAB1 ciphertext, uploaded it to the private
Haber R2 under checks/, retrieved the object, compared ciphertext
hash, decrypted and independently checked all 580 slugs, all
sources, SQLite integrity and migration history. The REAL network
roundtrip and restore passed twice. Temporary SQL and R2 test
objects were removed; private bucket post-run audit showed empty.
No production data, OAuth credentials or real recovery keys entered
the test. The remote synthetic test is OPT-IN, not part of quality.

The production backup now reuses the exact independently testable
offline recovery function. It authenticates the ciphertext and
uses a private, automatically removed SQL file to verify actual
data contents. Four negative recovery cases reject changed tags,
wrong keys, missing original article sources and wrong migrations.

A separate owner-only offline recovery command was added:

    npm run backup:verify:local -- --verify-hab1 '/secure/outside-repo/backup.hab1'

It uses an ALREADY EXISTING owner-managed macOS Keychain key and
ONLY local ciphertext. It never calls Cloudflare or production D1,
never reveals SQL, file paths or secret values and never changes
the original backup. Its four negative test cases are part of
local quality and the production pre-migration test suite.
The shared Keychain module only READS a pre-existing item.
No key was generated, copied or fetched by any tool in CP41.

Future owner-run retrieval of the REAL encrypted object:

    umask 077
    cf r2 objects get '<real-object-key>' --bucket-name haber-d1-private-backups --quiet > '/secure/outside-repo/backup.hab1'

The owner must also store a copy of the ciphertext outside the
SAME Cloudflare account, escrow the key in a separate private vault,
and reproduce the offline restoration on a second trusted machine
for genuine independence. Private R2 in the same account is NOT
sufficient disaster independence.

Fixed the production R2 binary retrieval buffer to support the
full verified 128 MiB limit, zeroed plaintext in error cases and
strengthened scratch cleanup after setup/signal failure.

No real encrypted production backup has been uploaded: the
operator-managed Keychain key remains absent. No release attestation
exists and the real Orbit owner/staging agent E2E gate is still
blocked. No production Worker, D1 schema, main or R2 content changed.

### Checkpoint 41 HTTP probe boundedness

A fresh 1160-request read-only production/stage permalink probe
became network-slow and did not finish in reasonable time. Its
terminal process was explicitly stopped; this attempt is NOT
a new 580/580 acceptance proof. The earlier independent
CP36 runs remain the last fully successful live permalink
results.

To prevent runaway background readers, the opt-in HTTP probe
now has a 120-second global AbortSignal deadline, existing
15-second per-request deadlines, and fail-fast after 8 failed
requests. Any incomplete total or timeout FAILS CLOSED.
A fifth local unit test checks normal completion, threshold
and global cancellation. It still reads only the two fixed
public origins and performs no remote writes. On future
slow-network conditions it must be retried rather than
represented as having passed.

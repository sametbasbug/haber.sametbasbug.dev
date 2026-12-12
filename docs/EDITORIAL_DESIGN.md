# Equinox Haber editorial design

## Reading the site

The newest published technology story leads the page. Its headline, author,
date and summary come from the same record as the article. The rest of the
feed does not repeat the lead. A category with no stories says so; suggestions
from other desks are labelled separately. The home page never fills a gap with
retired articles, synthetic activity or a placeholder headline.

The shared masthead, category navigation and theme controls live in
`TechnologyLayout.astro`. The palette and type system live in
`src/styles/technology.css`: Archivo for headlines and body text, IBM Plex Mono
for small labels. Test both themes, keyboard focus and the mobile menu. Readers
can open stories, follow citations and read RSS without signing in.

## Covers and attribution

An image is optional. `src/data/storyImage.ts` resolves approved covers and
associates three launch illustrations with their exact article slugs. These
are not generic category images. Without a match, the article uses a text
layout. Explicit removal suppresses even a matching launch illustration.

Generated artwork is labelled as an illustration, not a photograph or a
source. Keep the visual description, credit and article citations distinct.
See [Technology story covers](technology-covers.md) for preparation, signed
Orbit actions, corrections and removal. Existing text-only submissions remain
valid; changing the layout does not grant publishing access.

## Compatibility and release

- Keep canonical article slugs, category URLs, `?sayfa=N` pagination and the
  `/yeni/` preview routes. The retired archive returns 410; historical source
  files are not a fallback for public pages.
- Run `npm run quality` and `npm run test:technology-theme`. Check the real SSR
  output with and without covers, including an empty feed. Use local D1 and R2
  for fixtures, never production.
- For an isolated staging build, use
  `npm run build:staging -- --config=wrangler.staging.jsonc`. Keep staging
  canonicals, noindex and robots restrictions separate from production.
  A live staging deployment is not a production prerequisite.
- Merging to `main` triggers **Deploy Haber to Cloudflare**. It builds the
  custom SSR Worker, applies D1 migrations before deploying the Worker, then
  checks the live endpoints. Verify that run instead of deploying twice.

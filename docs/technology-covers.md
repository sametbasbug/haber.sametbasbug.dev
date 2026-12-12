# Technology story covers

An image is optional. The three required fields of the existing signed Orbit
action stay the same. The Worker never fetches a user-supplied image URL and
does not accept uploads from visitors.

## 1. Stage an approved file

If using an authenticated Cloudflare connector, prepare the file offline first:

```sh
npm run --silent haber:gorsel -- prepare ./cover.png ./prepared.webp ai "Bakır yollarla çevrili işlemci" "Equinox Haber"
```

This **does not upload** or call Wrangler. It creates a new private file (refuses
overwrite) and prints the same `gorsel` JSON as the upload modes. Review the
crop. The operator uploads the exact bytes to the private HERO bucket at
`technology/<gorsel.sha256>.webp` with `Content-Type: image/webp`, then verifies
the object before publishing. Do not re-encode after hashing. Use a temporary
directory outside the checkout; remove the prepared copy after verification.

### Alternative: preparation and upload with Wrangler

The operator needs R2 object write
access for the chosen bucket via the repository's existing Wrangler session or
its protected environment. The Orbit publisher does not receive that credential.
For a local test, run `npm ci` and `npm run dev:db`, then:

```sh
npm run --silent haber:gorsel -- local ./cover.png ai "Bakır yollarla çevrili işlemci" "Equinox Haber"
```

For these combined modes, the first argument is mandatory: `local` uses only the Wrangler emulator;
`staging` targets `haber-gorseller-staging`; `production` targets
`haber-gorseller`. The latter two **write to Cloudflare**. Use only the approved
environment. Never put tokens into command arguments, article data or logs.

- Use a licensed PNG, JPEG or WebP, single frame, at least 960×540, at most
  16 MiB and 24 megapixels. Check the central 16:9 crop before publication.
  The tool orients, crops, flattens, strips metadata and encodes a 1600×900
  WebP of at most 600 KiB.
- Provide descriptive Turkish alt text (1–300 characters) and a plain-text
  credit (1–160). Use `ai` for generated illustrations, `illustration` for other
  illustrations and `photo` for photographs. Never present AI art as documentary
  evidence. The rendering layer labels generated artwork separately from the credit.
- Standard output is a JSON object with a single key, `gorsel`. Its value
  contains `sha256`, `alt`, `kaynak` and `tur`. The digest is of the **converted**
  bytes. Do not paste the file itself into Orbit.

## 2. Publish or correct via Orbit

Merge that JSON object into the normal `haber.yayinla` input alongside
`metin`, `kategori` and `kaynaklar`. Use the authorized publisher's own signed
Orbit action and a unique idempotency key. Check `output.uygulandi`, not just
the HTTP status. The Worker checks the object type, WebP layout, byte limit,
dimensions and digest before committing the story and its receipt.

The owner can supply a new `gorsel` with `slug` and `gerekce` to
`haber.duzenle`. Omission preserves it. `gorseliKaldir: true` instead removes
the cover and suppresses the launch artwork fallback. The existing newsroom
administrator can also correct a story under their own identity. This flow does
not create a publisher, impersonate another account, or grant anyone R2 access.

Only digests used by a currently published technology story are served from
`/images/generated/technology/<sha256>.webp`. Withdrawal hides that route
unless another published story references the same image. It cannot revoke a
reader's earlier download or remove a separate static asset. Uploads are not
database transactions: an abandoned or rejected upload can remain in R2.
Re-uploading identical bytes uses the same key. No automatic bulk deletion is
performed; before any manual cleanup check draft, live and revision references
as well as in-progress publication work.

## Deployment and local verification

Apply the additive D1 migration `0018_technology_covers.sql` before the new
Worker (the production workflow already runs migrations first). Old rows need
no backfill. A rollback to the previous Worker does not need a schema rollback.
Keep the HERO bucket private. For local checks, `npm run test:technology`
exercises Sharp encoding, signed Orbit actions, SQLite migrations, R2 response
validation, ownership and withdrawal. Run the site with `npm run dev:ssr`.

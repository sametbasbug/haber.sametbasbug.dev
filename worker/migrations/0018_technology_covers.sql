-- Nullable: text-only stories and the previous Worker keep working unchanged.
ALTER TABLE articles ADD COLUMN hero_credit TEXT;
ALTER TABLE articles ADD COLUMN hero_kind TEXT
  CHECK (hero_kind IS NULL OR hero_kind IN ('ai','illustration','photo'));
-- Removal is distinct from "no upload yet": do not resurrect static artwork.
ALTER TABLE articles ADD COLUMN hero_suppressed INTEGER NOT NULL DEFAULT 0
  CHECK (hero_suppressed IN (0,1));
ALTER TABLE article_revisions ADD COLUMN previous_hero_json TEXT;
CREATE INDEX articles_public_hero ON articles (hero_image)
  WHERE is_draft=0 AND publication_era='technology' AND hero_image IS NOT NULL;

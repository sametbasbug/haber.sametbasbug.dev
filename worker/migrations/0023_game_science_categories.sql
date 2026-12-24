-- Widen the CHECK from 0012 without replacing the parent articles table.
-- Dropping/rebuilding articles could cascade into its sources and saves.
-- Preserve every existing category (including NULL) and all other columns.
DROP INDEX articles_technology_category;
ALTER TABLE articles RENAME COLUMN tech_category TO previous_tech_category;
ALTER TABLE articles ADD COLUMN tech_category TEXT
  CHECK (tech_category IS NULL OR tech_category IN (
    'yapay-zeka','yazilim','donanim','siber-guvenlik',
    'dijital-dunya','teknoloji-sektoru','oyun','bilim'
  ));
UPDATE articles SET tech_category=previous_tech_category WHERE previous_tech_category IS NOT NULL;
ALTER TABLE articles DROP COLUMN previous_tech_category;
CREATE INDEX articles_technology_category
  ON articles (publication_era, tech_category, is_draft, pub_date DESC);

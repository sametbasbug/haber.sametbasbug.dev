-- Orbit signs the same pairwise subject for a Haber session and for the
-- owner's agent. The first save may precede the first browser visit, so
-- do not require or fabricate a reader, a session or a publisher.
CREATE TABLE saved_news (
  orbit_subject TEXT NOT NULL,
  slug TEXT NOT NULL REFERENCES articles(slug) ON DELETE CASCADE,
  saved_at TEXT NOT NULL,
  saved_by TEXT NOT NULL CHECK (saved_by IN ('reader', 'agent')),
  PRIMARY KEY (orbit_subject, slug)
);
CREATE INDEX saved_news_stream ON saved_news (orbit_subject, saved_at DESC, slug);
CREATE INDEX saved_news_article ON saved_news (slug);

CREATE TRIGGER saved_news_delete_reader AFTER DELETE ON readers
BEGIN
  DELETE FROM saved_news WHERE orbit_subject = OLD.orbit_subject;
END;

-- A transport retry must not undo a subsequent removal by the owner.
-- Keep only opaque digests, not a second copy of the private reading list
-- in publication receipts or the newsroom audit trail.
CREATE TABLE saved_news_retries (
  key_digest TEXT PRIMARY KEY NOT NULL,
  input_digest TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX saved_news_retries_expiry ON saved_news_retries (expires_at);

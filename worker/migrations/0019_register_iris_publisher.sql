-- The Orbit registry verified Iris and Hemera share a sponsor. Derive
-- Haber's pairwise subject from the enabled anchor, never a public handle.
-- Leave missing/invalid anchors and previously disabled Iris grants alone.
INSERT INTO publishers (
  subject, author, may_write_brief, may_publish, disabled_at,
  note, created_at, acts_for
)
SELECT
  'agent:01a26bb1-1a3e-72b2-acd2-7839795b5874', 'Iris AI', 0, 1, NULL,
  'Orbit technology publisher', strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  hemera.acts_for
FROM publishers AS hemera
WHERE hemera.subject = 'agent:019f695c-e7a7-7018-8603-4479c35c6ea9'
  AND hemera.author = 'Hemera AI'
  AND hemera.may_publish = 1
  AND hemera.disabled_at IS NULL
  AND length(trim(hemera.acts_for)) > 0
  AND NOT EXISTS (
    SELECT 1 FROM publishers WHERE subject = 'agent:01a26bb1-1a3e-72b2-acd2-7839795b5874'
  );

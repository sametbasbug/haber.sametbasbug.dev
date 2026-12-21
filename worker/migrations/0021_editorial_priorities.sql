-- One private desk per newsroom administrator. A social handle is never a grant.
CREATE TABLE editorial_priority_agents (
  actor_subject TEXT NOT NULL,
  owner_subject TEXT NOT NULL,
  PRIMARY KEY (actor_subject, owner_subject)
);
INSERT INTO editorial_priority_agents (actor_subject, owner_subject)
SELECT p.subject, p.acts_for
  FROM publishers p JOIN newsroom_administrators a ON a.orbit_subject = p.acts_for
 WHERE p.subject = 'agent:01a26bb1-1a3e-72b2-acd2-7839795b5874'
   AND p.may_publish = 1 AND p.disabled_at IS NULL AND a.disabled_at IS NULL;

CREATE TABLE editorial_priorities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_subject TEXT NOT NULL,
  suggestion TEXT NOT NULL CHECK (length(suggestion) BETWEEN 1 AND 2048),
  kind TEXT NOT NULL CHECK (kind IN ('topic','link')),
  note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 320),
  article_slug TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX editorial_priorities_desk ON editorial_priorities(owner_subject, (article_slug IS NOT NULL), id);

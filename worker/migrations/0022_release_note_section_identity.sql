-- The existing origin index intentionally permits historical page reuse.
-- Only the new, canonically encoded English release-note section links are
-- unique. This also serializes concurrent signed writes with different slugs.
CREATE UNIQUE INDEX articles_openai_note_section
  ON articles(origin_url)
  WHERE origin_url GLOB 'https://help.openai.com/en/articles/6825453-chatgpt-release-notes#:~:text=*';

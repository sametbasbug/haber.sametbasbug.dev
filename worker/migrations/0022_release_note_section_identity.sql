-- The existing origin index intentionally permits historical page reuse.
-- Only the new, canonically encoded English release-note section links are
-- unique. This also serializes concurrent signed writes with different slugs.
CREATE UNIQUE INDEX articles_openai_note_section
  ON articles(origin_url)
  -- The literal is 74 ASCII characters; D1 limits LIKE/GLOB patterns to 50 bytes.
  WHERE substr(origin_url,1,74) = 'https://help.openai.com/en/articles/6825453-chatgpt-release-notes#:~:text=';

/** OpenAI Help Center article IDs survive locale, title and tracking changes.
 * This exception covers one document, never the rest of the Help Center. */
export const RELEASE_NOTES = "https://help.openai.com/en/articles/6825453-chatgpt-release-notes";
const DATE = /^(January|February|March|April|May|June|July|August|September|October|November|December) (?:[1-9]|[12]\d|3[01]), 20\d{2}$/u;
export type NoteSection = { date: string; heading: string };

export function isReleaseNotes(url: URL): boolean {
  if (url.hostname.replace(/\.$/u, "") !== "help.openai.com") return false;
  let path: string;
  try { path = decodeURIComponent(url.pathname); } catch { return false; }
  return /^\/(?:[a-z]{2,3}(?:-[a-z0-9]{2,8})*\/)?articles\/6825453(?:-[^/]+)?\/?$/iu.test(path);
}

// A standards-based Scroll-to-Text range, not an invented HTML id. A comma
// INSIDE either term must be percent-encoded, leaving only one range separator.
const fragmentTerm = (s: string) => encodeURIComponent(s).replace(/[!'()*-]/gu,
  (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
export function sectionLink({ date, heading }: NoteSection): string {
  return RELEASE_NOTES + "#:~:text=" + fragmentTerm(date) + "," + fragmentTerm(heading);
}

export function readSection(hash: string): NoteSection | null {
  const m = /^#:~:text=([^,&]+),([^,&]+)$/u.exec(hash);
  if (!m) return null;
  try {
    const [date, heading] = m.slice(1).map(s => decodeURIComponent(s).normalize("NFC").trim().replace(/\s+/gu, " "));
    if (!DATE.test(date) || heading.length < 4 || heading.length > 200 || /[\x00-\x1f<>]/u.test(heading)) return null;
    return { date, heading };
  } catch { return null; }
}

export function normalizedReleaseNotes(url: URL): string | null {
  if (!isReleaseNotes(url)) return null;
  const section = readSection(url.hash);
  return section ? sectionLink(section) : RELEASE_NOTES;
}

export const EMAIL_SECTION = sectionLink({ date: "December 15, 2026", heading: "Email your dot on ChatGPT Plus" });
// The legacy article was published Dec 16, but its primary source's date
// is Dec 15. Never infer this from a publication timestamp or a similar title.
const EMAIL_SLUG = "chatgpt-plus-aboneleri-kisisel-asistanlarina-e-postayla-gorev-verebilecek";
export function storedNoteIdentity(slug: string, origin: string | null): string | null {
  if (!origin) return null;
  let url: URL;
  try { url = new URL(origin); } catch { return null; }
  const normalized = normalizedReleaseNotes(url);
  if (normalized === RELEASE_NOTES && slug === EMAIL_SLUG && origin === RELEASE_NOTES) return EMAIL_SECTION;
  return normalized;
}

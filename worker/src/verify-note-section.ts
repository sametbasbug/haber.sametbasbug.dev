import { EMAIL_SECTION, RELEASE_NOTES, sectionLink, type NoteSection } from "./release-note-source.ts";

// Exact verbatim headings independently confirmed on the English source.
// These two seed proofs keep the historical data repair reproducible and do
// not require the remote site to stay online or retain these past sections.
const reviewed = new Set([
  EMAIL_SECTION,
  sectionLink({ date: "December 22, 2026", heading: "Your dot can follow along in meetings" }),
]);
// HTMLRewriter exposes raw reference text. Decode common publisher entities
// once; never accept a literal entity name as proof of a visible heading.
function visibleText(raw: string): string | null {
  const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  let supported = true;
  const text = raw.replace(/&(#(?:x[0-9a-f]+|[0-9]+)|[a-z][a-z0-9]+);/giu, (_, ref: string) => {
    if (Object.hasOwn(named, ref)) return named[ref];
    if (ref.startsWith("#")) {
      const hex = ref[1]?.toLowerCase() === "x";
      const n = parseInt(ref.slice(hex ? 2 : 1), hex ? 16 : 10);
      if (n >= 32 && n <= 0x10ffff && !(n >= 0x7f && n <= 0x9f) && !(n >= 0xd800 && n <= 0xdfff)) return String.fromCodePoint(n);
    }
    supported = false;
    return "";
  });
  return supported ? text.normalize("NFC").trim().replace(/\s+/gu, " ") : null;
}

/** Parse only real headings inside the article, never matches in the page's
 * JSON hydration data, navigation or prose. Reset date on every h1. */
export async function matchesOfficialSection(html: Response, section: NoteSection): Promise<boolean> {
  let date = "", current = "", visibleHeadings = 0, matches = 0;
  const selector = "article .article-content";
  const handler = (isDate: boolean): HTMLRewriterElementContentHandlers => ({
    element(el) {
      current = "";
      el.onEndTag(() => {
        const value = visibleText(current);
        if (isDate) date = value ?? "";
        else {
          visibleHeadings++;
          if (date === section.date && value === section.heading) matches++;
        }
      });
    },
    text(chunk) { current += chunk.text; },
  });
  const output = new HTMLRewriter().on(selector, { element() { date = ""; } })
    .on(selector + " h1", handler(true))
    .on(selector + " h2", handler(false)).transform(html);
  // Consume the native parser without keeping a copy of the document in JS.
  await output.body!.pipeTo(new WritableStream({ write() {} }));
  if (!visibleHeadings) throw new Error("unrecognized release notes document");
  return matches === 1;
}

export async function verifyNoteSection(section: NoteSection): Promise<"verified" | "invalid" | "unavailable"> {
  if (reviewed.has(sectionLink(section))) return "verified";
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 6000);
  try {
    // Fixed URL, no credentials, redirects or caller-controlled network destination.
    const remote = await fetch(RELEASE_NOTES, { redirect: "manual", signal: abort.signal,
      headers: { accept: "text/html" } });
    if (remote.status !== 200 || !remote.body || !/^text\/html(?:\s*;|$)/iu.test(remote.headers.get("content-type") ?? "")) return "unavailable";
    let bytes = 0;
    const bounded = remote.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({ transform(chunk, controller) {
      bytes += chunk.byteLength;
      if (bytes > 2 * 1024 * 1024) throw new Error("release notes too large");
      controller.enqueue(chunk);
    } }));
    return await matchesOfficialSection(new Response(bounded, { headers: { "content-type": "text/html;charset=utf-8" } }), section)
      ? "verified" : "invalid";
  } catch { return "unavailable"; }
  finally { clearTimeout(timer); abort.abort(); }
}

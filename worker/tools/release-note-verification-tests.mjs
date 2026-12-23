// Exercise the actual Workers HTMLRewriter rather than a Node DOM substitute.
// No credentials, network or D1. Miniflare/workerd are provided by Wrangler.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { RELEASE_NOTES, readSection, sectionLink } from "../src/release-note-source.ts";

const day = "December 18, 2026";
const title = "Support for Intel-based Macs ends January 15, 2027";
const voice = "Live 1.2, video, and screen sharing in ChatGPT Voice";
const fixed = { date: day, heading: title };
const headings = '<article><div class="prose article-content"><h1>December 22, 2026</h1>'
  + '<h2><b>Your dot can follow along in meetings</b></h2><p>Other prose.</p>'
  + '<h1>' + day + '</h1><h2><b>' + voice + '</b></h2><h2>' + title + '</h2>'
  + '<h1>December 15, 2026</h1><h2>Email your dot on ChatGPT Plus</h2></div></article>';
let upstream = () => new Response(headings, { headers: { "content-type": "text/html" } });
let reads = 0;
const root = new URL("../src/", import.meta.url).pathname;
const mf = new Miniflare(convertV4MiniflareOptions({
  modulesRoot: root, compatibilityDate: "2026-12-01",
  modules: [
    { type: "ESModule", path: root + "test-entry.js", contents:
      'import {verifyNoteSection} from "./verify-note-section.ts"; export default {async fetch(r) { return Response.json(await verifyNoteSection(await r.json())); }}' },
    ...["verify-note-section.ts", "release-note-source.ts"].map(file => ({
      type: "ESModule", path: root + file, contents: stripTypeScriptTypes(readFileSync(root + file, "utf8")),
    })),
  ],
  outboundService(req) { reads++; assert.equal(req.url, RELEASE_NOTES); return upstream(); },
}));
try {
  const test = async (q) => (await mf.dispatchFetch("http://test/", { method: "POST", body: JSON.stringify(q) })).json();
  assert.equal(await test(fixed), "verified");
  assert.equal(await test({ date: day, heading: voice }), "verified", "nested markup and multiple titles in one day");
  assert.deepEqual(readSection(new URL(sectionLink({ date: day, heading: voice })).hash),
    { date: day, heading: voice }, "encode commas separately");
  assert.equal(await test({ date: "December 15, 2026", heading: title }), "invalid", "cannot pair a real heading with another date");
  assert.equal(await test({ date: day, heading: "Other prose." }), "invalid", "body is not a feature heading");
  upstream = () => new Response('<article><div class="article-content"><h1>' + day + '</h1><h2>Real feature</h2></div></article>'
    + '<h1>' + day + '</h1><h2>' + title + '</h2><script type="application/json">"<h2>' + title + '</h2>"</script>',
    { headers: { "content-type": "text/html" } });
  assert.equal(await test(fixed), "invalid");
  upstream = () => new Response(headings.replace(title, "Voice &amp; meetings"), { headers: { "content-type": "text/html" } });
  assert.equal(await test({ date: day, heading: "Voice & meetings" }), "verified", "visible decoded heading");
  upstream = () => new Response(headings + headings, { headers: { "content-type": "text/html" } });
  assert.equal(await test(fixed), "invalid", "ambiguous repeated pair");
  upstream = () => new Response("<main>layout changed</main>", { headers: { "content-type": "text/html" } });
  assert.equal(await test(fixed), "unavailable");
  upstream = () => new Response(headings.repeat(7000), { headers: { "content-type": "text/html" } });
  assert.equal(await test(fixed), "unavailable", "bounded input");
  upstream = () => new Response(null, { status: 429 });
  assert.equal(await test(fixed), "unavailable");
  const before = reads;
  assert.equal(await test({ date: "December 22, 2026", heading: "Your dot can follow along in meetings" }), "verified");
  assert.equal(reads, before, "the reviewed entry survives upstream outages");
  console.log("Release-note evidence: dated headings, multiple features, unknown layout, size and upstream error paths passed (workerd)");
} finally { await mf.dispose(); }

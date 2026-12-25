import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { storyImage } from '../src/data/storyImage.ts';
import { storySources } from '../src/data/storySources.ts';

const read = path => readFileSync(path, 'utf8');
const home = read('src/components/news/TechnologyHome.astro');
const layout = read('src/layouts/TechnologyLayout.astro');
const css = read('src/styles/technology.css');
const article = read('src/pages/[...slug].astro');
const category = read('src/components/news/TechnologyCategory.astro');
let count = 0;
function check(ok, label) { assert.ok(ok, label); count++; }

check(home.includes("publicationEra: 'technology'"), 'only current technology feed');
check(!home.includes("publicationEra: 'legacy'"), 'historical feed not fetched into homepage');
check(!home.includes('<h1>Teknoloji</h1>'), 'no giant duplicative technology heading');
check(/<h1\b[^>]*>Son haberler<\/h1>/u.test(home), 'home opens with the latest-news heading');
check(!home.includes('lead-story') && /entries\.map\([\s\S]*?<TechnologyCard/u.test(home),
  'the full page, including the latest story, uses the normal card grid');
check(home.includes('role="status"') && home.includes('Şu anda yayımlanmış bir haber bulunmuyor.'), 'explicit empty feed instead of fabricated stories');
check(!home.includes('Arşivden teknoloji'), 'old archive never surfaced');

const story = { id: 'new-story-without-a-curated-cover', data: {} };
check(storyImage(story) === null, 'a story without an image stays text-only');
check(storyImage({ ...story, data: { heroImage: 'https://example.org/cover.webp' } }) === null,
  'unknown external images do not replace a missing cover');
const heroImage = '/images/generated/technology/' + 'a'.repeat(64) + '.webp';
const cover = storyImage({ ...story, data: { heroImage, heroAlt: 'İşlemci', heroKind: 'ai' } });
check(cover?.src === heroImage && cover.alt === 'İşlemci' && cover.isAI, 'approved cover, alt text and AI provenance');
check(storyImage({ ...story, data: { heroImage, heroSuppressed: true } }) === null, 'suppressed covers stay hidden');
for (const surface of [category, read('src/components/news/TechnologyCard.astro'), read('src/components/news/TechnologyStory.astro')]) {
  check(surface.includes('storyImage(') && /<img\b[^>]*\balt=\{image\.alt\}/u.test(surface),
    'categories, feed cards and story use accessible cover images');
}

const prose = '<p><a href="https://example.org/">Metindeki bağlantı</a></p>';
const urls = [
  'https://www.reachthefinals.com/patchnotes/12-70',
  'https://www.nvidia.com/en-us/geforce/news/reflex-2-the-finals-pc-latency-optimization-guide/',
  'https://www.nvidia.com/en-us/geforce/news/reflex-2-frame-warp-available-now-in-the-finals/',
];
function sourceFooter(urls) {
  const links = urls.map(url => `<a href="${url.replaceAll('&', '&#x26;')}">${new URL(url).hostname}</a>`);
  return prose + '<h2 id="kaynaklar">Kaynaklar</h2><ul><li>Ana kaynak: ' + links[0] + '</li></ul>'
    + '<h2 id="ek-kaynaklar">Ek kaynaklar</h2><ul>' + links.slice(1).map(link => `<li>${link}</li>`).join('') + '</ul>';
}
const rows = urls.map(url => ({url}));
const html = sourceFooter(urls);
const sources = storySources(html, rows);
check(sources?.bodyHtml === prose && sources.items.every((item, i) => item.url === urls[i]),
  'prose links and ordered source URLs preserved');
check(sources.items[1].title.includes('rehberi') && sources.items[2].title.includes('duyurusu')
  && sources.items.slice(1).every(item => item.domain === 'nvidia.com'), 'document labels follow their URLs, not positions');
check(!storySources(null, rows) && !storySources(html, []) && !storySources(html, rows.toReversed())
  && !storySources(html + '<p>Not</p>', rows), 'legacy or mismatched source sections keep original content');
const doubled = [urls[0], urls[0], ...urls.slice(1)];
const merged = storySources(sourceFooter(doubled), doubled.map(url => ({url})));
check(merged?.items.map(item => item.url).join('|') === urls.join('|'),
  'a repeated URL is removed without merging distinct pages on the same domain');
const stored = prose + '<h2 id="kaynaklar">Kaynaklar</h2><ul>' + urls
  .map(url => `<li><a href="${url}">Kaynak</a></li>`).join('') + '</ul>';
check(storySources(stored, rows)?.items.length === urls.length, 'a unified stored source list renders too');
const storyMarkup = read('src/components/news/TechnologyStory.astro');
check(storyMarkup.includes('<ul class="story-source-list"') && !storyMarkup.includes('>Ek kaynaklar</'),
  'the article presents one source list with no secondary heading');
const sample = ['new-guide?a=1&b=2', 'new-guide?a=2', '%3Cimg%3E', '%FF', '123'].map(path => 'https://example.org/' + path);
const fallback = storySources(sourceFooter(sample), sample.map(url => ({url})));
check(fallback?.items[0].title === 'New guide' && fallback.items[0].url === sample[0]
  && new Set(fallback.items.map(item => item.title)).size === sample.length
  && fallback.items.every(item => !/[<>&?]/u.test(item.title)), 'distinct plain-text path labels, no query data or markup');
const unsafe = ['javascript:alert(1)', 'https://example.org/'];
check(!storySources(sourceFooter(unsafe), unsafe.map(url => ({url}))), 'no new non-HTTP links');

check(layout.includes('aria-label="Equinox Haber ana sayfa"'), 'publication masthead retained');
const account = read('src/components/OturumDugmesi.astro');
check(layout.includes('<OturumDugmesi />') && layout.includes('isAccessibleForFree: true'),
  'optional account control alongside free public reading');
check(account.includes('oturumCereziVarMi(Astro.request)') && account.includes('girisAcik &&')
  && account.includes('method="POST" action="/giris/orbit" data-astro-reload')
  && account.includes('href="/profil/"') && !account.includes('fetch(') && !account.includes('<script'),
  'local session control; only an explicit form submission starts Orbit login');
check(layout.includes('data-topic-link="masa"'), 'publication identity is reachable from navigation');
check(!layout.includes('data-topic-link="arsiv"'), 'removed historical navigation');
for (const markup of [layout, home, category, read('src/pages/404.astro'), read('src/pages/hakkimizda.astro')]) {
  check(!/href=["']\/(?:yeni\/)?arsiv\/?["']/u.test(markup), 'no dead links to retired archives');
}
check(layout.includes('href="#ana-icerik"') && layout.includes('id="ana-icerik"'), 'working skip link');
check(css.includes(':focus-visible'), 'visible keyboard focus');
check(/<button\b(?=[^>]*data-theme-toggle)(?=[^>]*aria-label)[^>]*>/u.test(layout), 'accessible theme toggle');
check(article.includes("publicationEra: 'technology'"), 'static public routes exclude old stories');
check(read('src/pages/arsiv/index.astro').includes('status: 410'), 'legacy archive is gone');
check(!layout.includes('HABERİN KAYNAĞINA YAKIN'), 'no promotional masthead slogan');
check(!layout.includes('Bağımsız teknoloji yayını'), 'no redundant utility slogan');
check(!home.includes('EQUINOX HABER / GÜNDEM'), 'no repeated masthead in homepage');
console.log('Equinox Haber editorial design: ' + count + ' checks passed');

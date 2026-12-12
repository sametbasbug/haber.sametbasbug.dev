import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { storyImage } from '../src/data/storyImage.ts';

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
check(/<h1\b[\s\S]*?\{lead\.data\.title\}[\s\S]*?<\/h1>/u.test(home), 'lead headline uses published data');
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
for (const surface of [home, category, read('src/components/news/TechnologyCard.astro'), read('src/components/news/TechnologyStory.astro')]) {
  check(surface.includes('storyImage(') && /<img\b[^>]*\balt=\{image\.alt\}/u.test(surface),
    'front page, categories, cards and story use accessible cover images');
}

check(layout.includes('aria-label="Equinox Haber ana sayfa"'), 'publication masthead retained');
check(!layout.includes('OturumDugmesi'), 'reader navigation has no OAuth consent dependency');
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

// Short editorial labels for the launch stories, checked 2026-12-12.
// Match the full URL, never the story, the source position or just the host.
const titles = new Map([
  ['https://kde.org/announcements/gear/26.12.0/', 'KDE Gear 26.12 sürüm duyurusu'],
  ['https://blogs.kde.org/2026/11/08/dolphin-gets-a-columns-view-again/', 'Dolphin’de sütun görünümünün dönüşü'],
  ['https://kde.org/info/releases-26.12.0/', 'KDE Gear 26.12.0 kaynak kodu ve derleme bilgileri'],
  ['https://blog.github.com/changelog/2026-12-11-gpt-6-3-astra-in-github-copilot/', 'GitHub Copilot’ta GPT-6.3 Astra duyurusu'],
  ['https://docs.github.com/en/copilot/reference/copilot-billing/models-and-pricing', 'GitHub Copilot modelleri ve fiyatları'],
  ['https://www.reachthefinals.com/patchnotes/12-70', 'THE FINALS 12.7.0 yama notları'],
  ['https://www.nvidia.com/en-us/geforce/news/reflex-2-frame-warp-available-now-in-the-finals/', 'NVIDIA’nın Reflex 2 ve Frame Warp duyurusu'],
  ['https://www.nvidia.com/en-us/geforce/news/reflex-2-the-finals-pc-latency-optimization-guide/', 'THE FINALS: PC’de gecikmeyi azaltma rehberi'],
  ['https://blog.youtube/news-and-events/new-chapter-books-youtube/', 'YouTube’un yeni kitap sayfası duyurusu'],
  ['https://blog.youtube/culture-and-trends/booktube-list/', 'BookTube okuma listesi'],
  ['https://openai.com/index/expanding-chatgpt-for-academic-researchers/', 'Akademisyenlere ChatGPT erişimi duyurusu'],
  ['https://openai.com/index/science-at-the-frontier/', 'OpenAI’ın “Science at the Frontier” yazısı'],
  ['https://blog.google/innovation-and-ai/infrastructure-and-cloud/google-cloud/training-performance-benchmarks-tpus/', 'Google Cloud’un TPU ve GPU eğitim sonuçları'],
  ['https://mlcommons.org/2026/11/mlperf-training-v6-1-results/', 'MLPerf Training 6.1 sonuçları'],
  ['https://nvidianews.nvidia.com/news/nvidia-expands-vera-cpu-platform-to-accelerate-scientific-discovery', 'NVIDIA’nın bilimsel hesaplama için Vera CPU duyurusu'],
]);

function pathLabel(pathname: string): string {
  const slug = pathname.split('/').filter(Boolean).at(-1) ?? '';
  let text;
  try {
    text = decodeURIComponent(slug);
  } catch {
    return '';
  }
  text = text.replace(/\.(?:html?|aspx?|php|pdf)$/iu, '')
    .replace(/[^\p{L}\p{M}\p{N}.+]+/gu, ' ').trim();
  if (!/\p{L}/u.test(text) || /^(?:index|default|view|watch|article|[a-f\d]{20,})$/iu.test(text)) return '';
  const label = text[0]!.toUpperCase() + text.slice(1);
  return label.length > 96 ? label.slice(0, 95).trimEnd() + '…' : label;
}

// D1 already returns the ordered source rows. Only replace the generated
// footer when it matches them; older or incomplete records keep their HTML.
export function storySources(html: string | null, sources: { url: string }[] = []) {
  const start = html?.lastIndexOf('<h2 id="kaynaklar">Kaynaklar</h2>') ?? -1;
  if (!html || start < 0 || !sources.length || !html.trimEnd().endsWith('</ul>')) return null;
  const links = [...html.slice(start).matchAll(/<a href="([^"]+)">/gu)];
  if (links.length !== sources.length) return null;

  const items: { url: string; domain: string; title: string }[] = [];
  const seenLabels = new Set<string>();
  const seenUrls = new Set<string>();
  for (const [index, { url }] of sources.entries()) {
    const href = links[index]?.[1]?.replace(/&(?:amp|#x26);/gu, '&');
    if (href !== url || !URL.canParse(url)) return null;
    const parsed = new URL(url);
    if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) return null;
    if (seenUrls.has(parsed.href)) continue;
    seenUrls.add(parsed.href);
    const position = items.length + 1;
    const domain = parsed.hostname.replace(/^www\./u, '');
    const label = titles.get(url) ?? (pathLabel(parsed.pathname) || `Kaynak ${position}`);
    const key = domain + '/' + label.toLowerCase();
    const title = seenLabels.has(key) ? `${label} (${position})` : label;
    seenLabels.add(key);
    items.push({ url, domain, title });
  }
  return { bodyHtml: html.slice(0, start), items };
}

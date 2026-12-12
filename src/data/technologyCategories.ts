export const technologyCategories = [
  { label: 'Yapay Zekâ', slug: 'yapay-zeka' },
  { label: 'Yazılım', slug: 'yazilim' },
  { label: 'Donanım', slug: 'donanim' },
  { label: 'Siber Güvenlik', slug: 'siber-guvenlik' },
  { label: 'Dijital Dünya', slug: 'dijital-dunya' },
  { label: 'Teknoloji Sektörü', slug: 'teknoloji-sektoru' },
] as const;

export function categoryLabel(slug?: string) {
  return technologyCategories.find((category) => category.slug === slug)?.label ?? 'Teknoloji';
}

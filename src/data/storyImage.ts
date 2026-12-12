type IllustratedEntry = {
  id: string;
  data: {
    heroImage?: string;
    heroAlt?: string;
    heroKind?: string;
    heroCredit?: string;
    heroSuppressed?: boolean;
  };
};

interface StoryImage {
  src: string;
  alt: string;
  credit: string;
  isAI: boolean;
}

// These illustrations accompany specific articles published before uploads
// were available. They must not be reused as generic category placeholders.
const launchArt = new Map<string, StoryImage>([
  ['openai-akademisyenlere-ucretsiz-chatgpt-erisimini-200-bin-kisiye-ulastirmayi-hedefliyor', {
    src: '/images/editorial/library.webp',
    alt: 'Bir kütüphane masasında dizüstü bilgisayar, kitaplar ve araştırma notları.',
    credit: '', isAI: true,
  }],
  ['google-ironwood-tpu-ile-yeni-yapay-zeka-egitim-sonuclarini-paylasti', {
    src: '/images/editorial/chip.webp',
    alt: 'Mavi bir devre kartının üzerinde yapay zekâ işlemcisi.',
    credit: '', isAI: true,
  }],
  ['nvidia-bilimsel-hesaplama-icin-192-vera-islemcili-raf-sistemi-duyurdu', {
    src: '/images/editorial/server.webp',
    alt: 'Bir veri merkezinde yan yana dizilmiş sunucu rafları.',
    credit: '', isAI: true,
  }],
]);

export function storyImage({ id, data }: IllustratedEntry): StoryImage | null {
  if (data.heroSuppressed) return null;
  if (data.heroImage && /^\/images\/generated\/technology\/[a-f0-9]{64}\.webp$/u.test(data.heroImage)) {
    return {
      src: data.heroImage,
      alt: data.heroAlt?.trim() ?? '',
      credit: data.heroCredit?.trim() ?? '',
      isAI: data.heroKind === 'ai',
    };
  }
  return launchArt.get(id) ?? null;
}

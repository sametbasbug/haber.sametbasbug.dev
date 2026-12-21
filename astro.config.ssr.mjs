// @ts-check
// SSR yapılandırması — YALNIZ Worker dağıtımı için.
//
// `astro.config.mjs` dokunulmadan duruyor ve GitHub Pages'e giden statik
// derleme aynen çalışmaya devam ediyor. İki config'in ayrı olması kasıtlı:
// D1 yolu kanıtlanana kadar canlı dağıtımın tek satırı bile değişmemeli.
import { defineConfig } from 'astro/config';
import { unified } from '@astrojs/markdown-remark';
import cloudflare from '@astrojs/cloudflare';
import { fileURLToPath } from 'node:url';

/*
 * Yayın uçları ve görsel yolu YALNIZ bu yapılandırmaya enjekte ediliyor,
 * `src/pages/` altında durmuyorlar.
 *
 * Gerekçe: `prerender = false` taşıyan bir rota adaptör ister ve statik
 * derlemede adaptör yok. `src/pages/api/` altına konduklarında `npm run build`
 * düşüyordu — yani canlıda çalışan dağıtım yolu, henüz doğrulanmamış yenisi
 * uğruna bozulmuş oluyordu. Rotanın nerede yaşadığı bir dosya düzeni tercihi;
 * çalışan bir dağıtımı kırmak değil.
 */
function yayinUclari() {
  return {
    name: 'haber-yayin-uclari',
    hooks: {
      /** @param {{ injectRoute: (route: { pattern: string, entrypoint: string }) => void }} ctx */
      'astro:config:setup': ({ injectRoute }) => {
        /* Orbit ile giriş. Üçü de yalnız sunucu modunda var: statik
           derlemede oturum diye bir şey yok. */
        injectRoute({ pattern: '/giris/orbit', entrypoint: './src/server/routes/giris.ts' });
        injectRoute({ pattern: '/giris/orbit/donus', entrypoint: './src/server/routes/giris-donus.ts' });
        injectRoute({ pattern: '/giris/hata', entrypoint: './src/server/routes/giris-hata.astro' });
        injectRoute({ pattern: '/cikis', entrypoint: './src/server/routes/cikis.ts' });

        injectRoute({ pattern: '/api/brief', entrypoint: './src/server/routes/brief.ts' });
        injectRoute({ pattern: '/api/publish', entrypoint: './src/server/routes/publish.ts' });
        injectRoute({ pattern: '/api/orbit-eylem', entrypoint: './src/server/routes/orbit-eylem.ts' });
        injectRoute({ pattern: '/api/haber-yonetim', entrypoint: './src/server/routes/technology-admin.ts' });
        injectRoute({ pattern: '/yayin-oncelikleri', entrypoint: './src/server/routes/editorial-priorities.astro' });
        injectRoute({ pattern: '/api/yayin-oncelikleri', entrypoint: './src/server/routes/editorial-priorities-form.ts' });
        injectRoute({ pattern: '/yonetim', entrypoint: './src/server/routes/technology-admin.astro' });
        /* Denetim sayfası da yalnız sunucu modunda. `src/pages/` altına
           konulduğunda STATİK derleme kırılıyor: `prerender = false` taşıyan
           bir sayfa adaptörsüz derlemede `NoAdapterInstalled` veriyor. Statik
           derleme hâlâ geri dönüş yolu (bkz. `wrangler.ssr.jsonc`), yani
           kırılması kabul edilebilir değil. */
        injectRoute({ pattern: '/kaydedilenler', entrypoint: './src/server/routes/kaydedilenler.ts' });
        injectRoute({ pattern: '/profil', entrypoint: './src/server/routes/profil.astro' });
        injectRoute({ pattern: '/denetim', entrypoint: './src/server/routes/denetim.astro' });
        injectRoute({ pattern: '/images/generated/[...path]', entrypoint: './src/server/routes/hero.ts' });
        /* Site haritası statikte `@astrojs/sitemap` tarafından derleme anında
           üretiliyor; sunucu modunda üretilmiyor ve `robots.txt` ona işaret
           ediyor. Karşılıkları burada. */
        injectRoute({ pattern: '/sitemap-index.xml', entrypoint: './src/server/routes/sitemap-index.ts' });
        injectRoute({ pattern: '/sitemap-0.xml', entrypoint: './src/server/routes/sitemap-0.ts' });
      },
    },
  };
}

// A staging-only SEO build must NEVER be packaged with a production
// canonical domain, and a production Worker must NEVER inherit the
// staging noindex build flag or its site origin from a shell/CI setting.
const PRODUCTION_ORIGIN = 'https://haber.sametbasbug.dev';
const STAGING_ORIGIN = 'https://haber-site-staging.samett33710.workers.dev';
const stagingBuild = process.env.PUBLIC_HABER_STAGING === 'true';
const configuredSite = process.env.PUBLIC_SITE_URL || PRODUCTION_ORIGIN;
const configuredNews = process.env.PUBLIC_NEWS_SITE_URL || PRODUCTION_ORIGIN;
const expectedOrigin = stagingBuild ? STAGING_ORIGIN : PRODUCTION_ORIGIN;
if (configuredSite !== expectedOrigin || configuredNews !== expectedOrigin) {
  throw new Error('Haber SSR build BLOCKED: canonical site/news origins must match its environment.');
}

export default defineConfig({
  site: configuredSite,
  // Ayrı çıktı dizini şart: iki config aynı `dist/`'i paylaşırsa biri
  // diğerinin çıktısını siler ve CI'daki statik derleme sessizce SSR
  // çıktısının üstüne yazar.
  // Never place a staging bundle at the production Wrangler entrypoint.
  // A raw production Wrangler command must not pick up staging noindex.
  outDir: stagingBuild ? './dist-ssr-staging' : './dist-ssr',

  output: 'server',
  adapter: cloudflare(),
  integrations: [yayinUclari()],
  /*
   * Markdown işlemcisi: `unified`, Astro 7 varsayılanı olan `satteri` değil.
   *
   * Gerekçe teknik bir zorunluluktan geliyor. `satteri` bir napi native
   * modülü; Cloudflare Workers derlemesinde `wasm32-wasi` varyantına düşüyor
   * ve o varyant paylaşımlı `WebAssembly.Memory`, çalışma anında `fetch` ile
   * wasm yükleme ve Web Worker istiyor — workerd'de üçü de yok. Yani yayın
   * Worker'ı markdown'ı `satteri` ile render EDEMEZ.
   *
   * İki işlemci bırakılabilirdi: site `satteri`, Worker `unified`. Çıktıları
   * ölçüldü ve 587 haberin 587'sinde aynıydı, tek fark URL'lerdeki `&`
   * kaçışının biçimi (`&amp;` / `&#x26;`, ikisi de geçerli HTML). Ama bugün
   * anlaşan iki işlemci yarın ayrışabilir; tek işlemci ayrışamaz. Sitenin de
   * `unified` kullanması, D1'den gelen haberle arşivdeki haberin bayt bayt
   * aynı sayfayı üretmesini yapısal olarak garantiliyor.
   *
   * `unified` Astro'nun desteklediği ikinci işlemcidir, bir geçici çözüm
   * değil.
   */
  markdown: {
    processor: unified(),

    /*
     * Sözdizimi vurgulaması kapalı. Arşivdeki 587 haberin hiçbirinde kod
     * bloğu yok (ölçüldü) ve POLICY.md gövdede madde işaretli listeyi bile
     * yasaklıyor. Açık bırakıldığında Shiki'nin dilbilgileri Worker paketine
     * giriyor — emacs-lisp 772 KB, cpp 768 KB, wasm 608 KB — ve hiç
     * kullanılmayacak bir özellik yüzünden boyut sınırı aşılıyor.
     */
    syntaxHighlight: false,
  },

  compressHTML: true,

  vite: {
    resolve: {
      alias: {
        /*
         * Binding erişimi tek bir modülde ve mod başına değişiyor.
         *
         * Takma ad ÇIPLAK bir tanımlayıcıya bağlı (`#runtime-env`), göreli
         * yola değil: Vite takma adları içe aktarma DİZESİYLE eşleştiriyor,
         * çözülmüş dosya yoluyla değil. Mutlak yolu anahtar yapmak sessizce
         * hiçbir şey eşleştirmiyor — dal budanıyor, `getDatabase()` sabit
         * `undefined` dönüyor ve sayfa farkına varmadan koleksiyona düşüyor.
         * Bu tam olarak başıma geldi ve ancak mutasyon testiyle görüldü.
         */
        "#runtime-env": fileURLToPath(new URL("./src/data/runtimeEnv.workers.ts", import.meta.url)),
        "#news-source": fileURLToPath(new URL("./src/data/newsSource.workers.ts", import.meta.url)),
      },
    },
  },
});

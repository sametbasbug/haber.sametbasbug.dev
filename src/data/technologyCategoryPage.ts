import { EQUINOX_HABER_PAGE_SIZE, getPublishedEquinoxHaber, getPublishedEquinoxHaberCount } from './equinoxHaber';
import { technologyCategories } from './technologyCategories';
import { lastTechnologyPage, technologyPage } from './technologyPagination';

/** Both public and preview editions read the same paginated D1 stream. */
export async function technologyCategoryPage(slug: string | undefined, rawPage: string | null) {
  const category = technologyCategories.find((item) => item.slug === slug);
  if (!category) return null;
  const filter = { publicationEra: 'technology' as const, techCategory: category.slug };
  const count = await getPublishedEquinoxHaberCount(filter);
  const size = EQUINOX_HABER_PAGE_SIZE;
  const page = technologyPage(rawPage, lastTechnologyPage(count, size));
  if (page === null) return null;

  const listing = { includeTags: false, includeSources: false };
  const items = count === 0 ? [] : await getPublishedEquinoxHaber({
    ...filter, ...listing, limit: size + 1, offset: (page - 1) * size,
  });
  // When a desk is empty, offer a clearly separate way back into the real
  // coverage. No category filler and no links into the retired archive.
  const suggestions = count > 0 ? [] : await getPublishedEquinoxHaber({
    publicationEra: 'technology', ...listing, limit: 2,
  });

  return {
    category, count, page, entries: items.slice(0, size), hasNext: items.length > size, suggestions,
  };
}

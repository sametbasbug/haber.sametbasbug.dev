export const TECHNOLOGY_HOME_PAGE_SIZE = 12;

/**
 * Newsroom pagination is based on published rows, never an arbitrary max
 * query parameter. A valid first page exists even before the first genuine
 * technology story. Later pages exist only when they contain real stories.
 */
export function lastTechnologyPage(total: number, pageSize: number): number {
  if (!Number.isSafeInteger(total) || total < 0 || !Number.isSafeInteger(pageSize) || pageSize < 1) {
    throw new Error('invalid technology pagination count');
  }
  return Math.max(1, Math.ceil(total / pageSize));
}

export function technologyPage(raw: string | null, lastPage: number): number | null {
  if (!Number.isSafeInteger(lastPage) || lastPage < 1) return null;
  if (raw === null) return 1;
  if (!/^[1-9][0-9]*$/u.test(raw)) return null;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed <= lastPage ? parsed : null;
}

/** The lead is rendered above the feed, not in its page-size budget. */
export function technologyHomeLastPage(total: number): number {
  return lastTechnologyPage(total === 0 ? 0 : total - 1, TECHNOLOGY_HOME_PAGE_SIZE);
}

export function technologyHomeWindow(page: number): { limit: number; offset: number } {
  return page === 1
    ? { limit: TECHNOLOGY_HOME_PAGE_SIZE + 1, offset: 0 }
    : { limit: TECHNOLOGY_HOME_PAGE_SIZE, offset: (page - 1) * TECHNOLOGY_HOME_PAGE_SIZE + 1 };
}

/** Keep numbered navigation compact as the news archive grows. */
export function technologyPageLinks(current: number, last: number): (number | 'gap')[] {
  const pages = last <= 5
    ? Array.from({ length: last }, (_, index) => index + 1)
    : [...new Set([1, Math.max(2, Math.min(current - 1, last - 3)),
      Math.max(3, Math.min(current, last - 2)), Math.max(4, Math.min(current + 1, last - 1)), last])];
  return pages.flatMap((page, index) => index > 0 && page - pages[index - 1] > 1 ? ['gap', page] : [page]);
}

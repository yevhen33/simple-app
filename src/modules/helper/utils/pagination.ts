export type PageItem = number | 'dots';

/**
 * Page buttons to show between "prev" and "next".
 * Long lists collapse to the first pages, the current page and the last pages, joined by dots.
 */
export function getPageItems(current: number, pagesCount: number, maxPages: number): PageItem[] {
  const all = Array.from({ length: pagesCount }, (_, i) => i + 1);
  if (pagesCount < maxPages) return all;

  const items: PageItem[] = [];
  const inMiddle = current > 2 && current < pagesCount;

  for (let i = 0; i < pagesCount; i++) {
    const page = i + 1;
    if (inMiddle) {
      if (i === 1) items.push('dots');
      else if (i > 1 && i < pagesCount - 2 && page !== current) continue;
      else if (i === pagesCount - 2 && page !== current) items.push('dots');
      else items.push(page);
    } else if (i === 2) {
      items.push('dots');
    } else if (i > 2 && i < pagesCount - 2) {
      continue;
    } else {
      items.push(page);
    }
  }
  return items;
}

export function clampPage(page: number, pagesCount: number): number {
  return Math.min(Math.max(1, page), Math.max(1, pagesCount));
}

/**
 * Renders every item; one that fails is logged and left out instead of
 * taking the whole page down with it.
 */
export async function renderAll<T>(
  items: readonly T[],
  render: (item: T) => Promise<HTMLElement>
): Promise<HTMLElement[]> {
  const results = await Promise.allSettled(items.map(render));
  return results.flatMap(result => {
    if (result.status === 'fulfilled') return [result.value];
    console.error('Skipping an item that failed to render', result.reason);
    return [];
  });
}

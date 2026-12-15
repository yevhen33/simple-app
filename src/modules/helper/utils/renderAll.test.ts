import { describe, expect, it, vi } from 'vitest';
import { renderAll } from './renderAll.ts';

describe('renderAll', () => {
  it('keeps the items that rendered and skips the one that failed', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const render = async (name: string) => {
      if (name === 'broken') throw new TypeError("Cannot read properties of null (reading 'name')");
      const el = document.createElement('div');
      el.textContent = name;
      return el;
    };

    const result = await renderAll(['a', 'broken', 'b'], render);

    expect(result.map(el => el.textContent)).toEqual(['a', 'b']);
    expect(log).toHaveBeenCalledTimes(1);
  });
});

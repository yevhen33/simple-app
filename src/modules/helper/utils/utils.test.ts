import { describe, expect, it } from 'vitest';
import { shortenFileName } from './dragAndDrop.ts';
import { elementCreate } from './elementCreate.ts';
import { escapeHtml } from './escapeHtml.ts';
import { getTimeDiff } from './getTimeDiff.ts';
import { clampPage, getPageItems } from './pagination.ts';

describe('escapeHtml', () => {
  it('neutralises markup and attribute breakouts', () => {
    expect(escapeHtml('<img src=x onerror="alert(1)">')).toBe(
      '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;'
    );
    expect(escapeHtml("it's & ok")).toBe('it&#39;s &amp; ok');
  });

  it('turns null and undefined into an empty string', () => {
    expect(escapeHtml(undefined)).toBe('');
    expect(escapeHtml(null)).toBe('');
  });
});

describe('getTimeDiff', () => {
  const now = Date.parse('2026-01-10T12:00:00Z');

  it.each([
    ['2026-01-07T12:00:00Z', '3d. ago'],
    ['2026-01-10T07:00:00Z', '5h. ago'],
    ['2026-01-10T11:48:00Z', '12m. ago'],
    ['2026-01-10T11:59:30Z', 'now']
  ])('%s -> %s', (date, expected) => {
    expect(getTimeDiff(date, now)).toBe(expected);
  });
});

describe('getPageItems', () => {
  it('lists every page when there are few', () => {
    expect(getPageItems(1, 4, 5)).toEqual([1, 2, 3, 4]);
  });

  it('collapses the middle near the start and end', () => {
    expect(getPageItems(1, 10, 5)).toEqual([1, 2, 'dots', 9, 10]);
    expect(getPageItems(10, 10, 5)).toEqual([1, 2, 'dots', 9, 10]);
  });

  it('keeps the current page visible in the middle', () => {
    expect(getPageItems(5, 10, 5)).toEqual([1, 'dots', 5, 'dots', 10]);
    expect(getPageItems(9, 10, 5)).toEqual([1, 'dots', 9, 10]);
  });

  it('clamps pages into range', () => {
    expect(clampPage(0, 5)).toBe(1);
    expect(clampPage(6, 5)).toBe(5);
    expect(clampPage(3, 0)).toBe(1);
  });
});

describe('shortenFileName', () => {
  it.each([
    ['cat.png', 'cat.png'],
    ['holiday-photo.jpg', 'holiday-...jpg'],
    ['archive.tar.gz', 'archive....gz'],
    ['README', 'README']
  ])('%s -> %s', (name, expected) => {
    expect(shortenFileName(name)).toBe(expected);
  });
});

describe('elementCreate', () => {
  it('builds an element with classes, text, id and attribute', () => {
    const el = elementCreate({
      elem: 'a',
      class: 'btn, btn-small',
      text: 'Go',
      id: 'go',
      attName: 'href',
      att: '#feed'
    });
    expect(el.tagName).toBe('A');
    expect([...el.classList]).toEqual(['btn', 'btn-small']);
    expect(el.textContent).toBe('Go');
    expect(el.id).toBe('go');
    expect(el.getAttribute('href')).toBe('#feed');
  });

  it('treats text as text, not HTML', () => {
    const el = elementCreate({ elem: 'div', text: '<b>bold</b>' });
    expect(el.children).toHaveLength(0);
  });
});

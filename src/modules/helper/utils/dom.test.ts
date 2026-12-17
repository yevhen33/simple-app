import { describe, expect, it } from 'vitest';
import { setHeaderSignedIn } from './dom.ts';

describe('setHeaderSignedIn', () => {
  it('shows the menu and Exit only when signed in; the theme toggle always', () => {
    document.body.innerHTML = `<header><nav></nav>
      <div class="header-actions"><button id="theme-btn"></button><button id="exit-btn"></button></div>
    </header>`;
    const header = document.querySelector('header');
    const hidden = (selector: string) => document.querySelector<HTMLElement>(selector)?.hidden;

    setHeaderSignedIn(false);
    expect(header?.classList.contains('active')).toBe(false);
    expect([hidden('nav'), hidden('#exit-btn'), hidden('#theme-btn')]).toEqual([true, true, false]);

    setHeaderSignedIn(true);
    expect(header?.classList.contains('active')).toBe(true);
    expect([hidden('nav'), hidden('#exit-btn'), hidden('#theme-btn')]).toEqual([
      false,
      false,
      false
    ]);
  });
});

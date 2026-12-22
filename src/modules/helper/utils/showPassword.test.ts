import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logPage } from '../../views/templates/logPage.ts';
import { resetPasswordPage } from '../../views/templates/passwordResetPages.ts';
import { regPage } from '../../views/templates/registerPage.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe.each([
  ['login', logPage],
  ['registration', regPage],
  ['password reset', resetPasswordPage]
])('password toggle in the %s form', (_name, page) => {
  function setup() {
    document.body.replaceChildren(page());
    const toggle = document.querySelector<HTMLButtonElement>('[aria-label="Show password"]');
    const input = document.querySelector<HTMLInputElement>('#password');
    if (!toggle || !input) throw new Error('No password field');
    return { toggle, input };
  }

  it('is a button that Tab reaches and that does not submit the form', () => {
    const { toggle } = setup();
    expect(toggle.tagName).toBe('BUTTON');
    expect(toggle.type).toBe('button');
    toggle.focus();
    expect(document.activeElement).toBe(toggle);
  });

  it('shows the password, says so, and hides it again by itself or on a second press', () => {
    const { toggle, input } = setup();
    expect(toggle.getAttribute('aria-pressed')).toBe('false');

    toggle.click();
    expect([input.type, toggle.getAttribute('aria-pressed')]).toEqual(['text', 'true']);
    toggle.click();
    expect([input.type, toggle.getAttribute('aria-pressed')]).toEqual(['password', 'false']);

    toggle.click();
    vi.advanceTimersByTime(2000);
    expect([input.type, toggle.getAttribute('aria-pressed')]).toEqual(['password', 'false']);
  });
});

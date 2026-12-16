import { beforeEach, describe, expect, it } from 'vitest';
import { applyTheme, getTheme, nextTheme, THEME_STORAGE_KEY, themeToggle } from './themeService.ts';

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  document.body.innerHTML = '<button id="theme-btn" type="button"></button>';
});

describe('theme preference', () => {
  it('follows the system until the user picks a theme', () => {
    expect(getTheme()).toBe('system');
  });

  it('ignores an unknown stored value', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'neon');
    expect(getTheme()).toBe('system');
  });

  it('applies a theme to <html> and remembers it', () => {
    applyTheme('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(getTheme()).toBe('dark');
  });

  it('cycles light → dark → system → light', () => {
    expect(nextTheme('light')).toBe('dark');
    expect(nextTheme('dark')).toBe('system');
    expect(nextTheme('system')).toBe('light');
  });
});

describe('themeToggle', () => {
  const button = () => document.getElementById('theme-btn') as HTMLButtonElement;

  it('shows the saved theme without saving anything on start-up', () => {
    themeToggle();
    expect(document.documentElement.dataset.theme).toBe('system');
    expect(button().getAttribute('aria-label')).toBe('Theme: System. Switch to Light');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });

  it('restores the saved theme', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    themeToggle();
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(button().getAttribute('aria-label')).toBe('Theme: Dark. Switch to System');
  });

  it('switches and saves the theme on each click', () => {
    themeToggle();

    button().click();
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');

    button().click();
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(button().getAttribute('aria-label')).toBe('Theme: Dark. Switch to System');
  });

  it('does nothing on pages without the button', () => {
    document.body.innerHTML = '';
    expect(() => themeToggle()).not.toThrow();
  });
});

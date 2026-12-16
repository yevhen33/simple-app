export type ThemeMode = 'light' | 'dark' | 'system';

/** Also read by the inline script in index.html, which applies the theme before the CSS loads. */
export const THEME_STORAGE_KEY = 'theme';

const THEME_ORDER: readonly ThemeMode[] = ['light', 'dark', 'system'];

const THEME_LABELS: Record<ThemeMode, { icon: string; name: string }> = {
  light: { icon: '☀', name: 'Light' },
  dark: { icon: '☾', name: 'Dark' },
  system: { icon: '◐', name: 'System' }
};

function isThemeMode(value: unknown): value is ThemeMode {
  return THEME_ORDER.some(mode => mode === value);
}

/** The saved choice; "system" (follow the OS) until the user picks one. */
export function getTheme(): ThemeMode {
  const stored = localStorage.getItem(THEME_STORAGE_KEY);
  return isThemeMode(stored) ? stored : 'system';
}

/** CSS reads data-theme on <html>; "system" leaves the choice to prefers-color-scheme. */
export function applyTheme(mode: ThemeMode): void {
  document.documentElement.dataset.theme = mode;
  localStorage.setItem(THEME_STORAGE_KEY, mode);
}

export function nextTheme(mode: ThemeMode): ThemeMode {
  const index = THEME_ORDER.indexOf(mode);
  return THEME_ORDER[(index + 1) % THEME_ORDER.length] ?? 'system';
}

function renderButton(button: HTMLElement, mode: ThemeMode): void {
  const { icon, name } = THEME_LABELS[mode];
  const next = THEME_LABELS[nextTheme(mode)].name;
  button.textContent = icon;
  // The glyph alone means nothing to a screen reader
  button.setAttribute('aria-label', `Theme: ${name}. Switch to ${next}`);
  button.title = `Theme: ${name}`;
}

/** The header button cycles Light → Dark → System. */
export function themeToggle(): void {
  const button = document.getElementById('theme-btn');
  if (!button) return;
  let mode = getTheme();
  // Only show the mode here; it is saved once the user actually picks one
  document.documentElement.dataset.theme = mode;
  renderButton(button, mode);

  button.addEventListener('click', () => {
    mode = nextTheme(mode);
    applyTheme(mode);
    renderButton(button, mode);
  });
}

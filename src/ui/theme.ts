/**
 * Light/dark theme. "system" follows the operating system setting; the CSS
 * handles that with a media query, so there is no flash of the wrong theme.
 */
import type { Theme } from '../app/persistence';

export const THEMES: readonly Theme[] = ['system', 'light', 'dark'];

export const themeLabel = (t: Theme): string =>
  t === 'system' ? 'Theme: automatic' : t === 'light' ? 'Theme: light' : 'Theme: dark';

export const nextTheme = (t: Theme): Theme => THEMES[(THEMES.indexOf(t) + 1) % THEMES.length]!;

export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  if (theme === 'system') delete root.dataset['theme'];
  else root.dataset['theme'] = theme;
}

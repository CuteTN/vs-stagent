import { useEffect } from 'react';
import type { ThemeName } from '../shared/settings.ts';

// 🎨 Themes (D-214, D-215): <html data-theme="dark | light | pink | blue">. 🖥 System resolves to dark or light and
// follows Windows live. The ⚙ setting is the truth; a local copy lets index.html paint the right theme on the first frame.

const resolve = (t: ThemeName): Exclude<ThemeName, 'system'> => (t === 'system' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : t);

export function applyTheme(t: ThemeName): void {
  localStorage.setItem('stagent:theme', t);
  document.documentElement.dataset.theme = resolve(t);
}

/** Keeps the page in your theme: on change, and (🖥 System) whenever Windows flips between light and dark. */
export function useTheme(theme: ThemeName | undefined): void {
  useEffect(() => {
    if (!theme) return;
    applyTheme(theme);
    if (theme !== 'system') return;
    const mq = matchMedia('(prefers-color-scheme: light)');
    const flip = () => applyTheme('system');
    mq.addEventListener('change', flip);
    return () => mq.removeEventListener('change', flip);
  }, [theme]);
}

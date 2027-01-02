import { ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Key, Lang, translate } from './i18n';
import { markPushLang } from './pushLang';

export type Theme = 'light' | 'dark';

type Prefs = {
  lang: Lang;
  theme: Theme;
  setLang: (lang: Lang) => void;
  setTheme: (theme: Theme) => void;
  t: (key: Key, vars?: Record<string, string | number>) => string;
};

const LANG_KEY = 'wh_lang';
const THEME_KEY = 'wh_theme';

function stored<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const value = localStorage.getItem(key);
    return allowed.includes(value as T) ? (value as T) : fallback;
  } catch {
    return fallback;
  }
}

function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode: the choice lives until reload */
  }
}

const PrefsContext = createContext<Prefs | null>(null);

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => stored(LANG_KEY, ['ru', 'uz', 'tg'] as const, 'ru'));
  const [theme, setThemeState] = useState<Theme>(() => stored(THEME_KEY, ['light', 'dark'] as const, 'dark'));

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    const themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) themeColor.setAttribute('content', theme === 'light' ? '#f5f5f7' : '#000000');
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang === 'uz' ? 'uz-Cyrl' : lang === 'tg' ? 'tg' : 'ru';
    document.title = lang === 'tg' ? 'Анбор — роҳбар' : lang === 'uz' ? 'Омбор — раҳбар' : 'Склад — руководитель';
  }, [lang]);

  const setLang = useCallback((next: Lang) => {
    markPushLang(stored<Lang>(LANG_KEY, ['ru', 'uz', 'tg'], 'ru'), next);
    remember(LANG_KEY, next);
    setLangState(next);
  }, []);
  const setTheme = useCallback((next: Theme) => {
    remember(THEME_KEY, next);
    const root = document.documentElement;
    root.classList.add('theme-fade');
    window.setTimeout(() => root.classList.remove('theme-fade'), 500);
    setThemeState(next);
  }, []);
  const t = useCallback((key: Key, vars?: Record<string, string | number>) => translate(lang, key, vars), [lang]);

  const value = useMemo(() => ({ lang, theme, setLang, setTheme, t }), [lang, theme, setLang, setTheme, t]);
  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>;
}

export function usePrefs(): Prefs {
  const prefs = useContext(PrefsContext);
  if (!prefs) throw new Error('PrefsProvider is missing');
  return prefs;
}

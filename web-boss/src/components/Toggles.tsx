import { usePill } from '../pill';
import { usePrefs } from '../prefs';

export function Toggles() {
  const { lang, theme, setLang, setTheme, t } = usePrefs();
  const seg = usePill<HTMLDivElement>(lang);
  return (
    <div className="toggles">
      <div className="seg" role="group" aria-label={t('language')} ref={seg}>
        <button type="button" className={lang === 'ru' ? 'on' : ''} aria-pressed={lang === 'ru'} lang="ru" title="Русский" onClick={() => setLang('ru')}>Рус</button>
        <button type="button" className={lang === 'uz' ? 'on' : ''} aria-pressed={lang === 'uz'} lang="uz" title="Ўзбекча" onClick={() => setLang('uz')}>Ўзб</button>
        <button type="button" className={lang === 'tg' ? 'on' : ''} aria-pressed={lang === 'tg'} lang="tg" title="Тоҷикӣ" onClick={() => setLang('tg')}>Тоҷ</button>
      </div>
      <button
        type="button"
        className="icon-btn"
        aria-label={`${t('theme')}: ${theme === 'dark' ? t('themeDark') : t('themeLight')}`}
        title={theme === 'dark' ? t('themeLight') : t('themeDark')}
        onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
      >
        {theme === 'dark' ? (
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
          </svg>
        )}
      </button>
    </div>
  );
}

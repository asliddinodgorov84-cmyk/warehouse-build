import { useState } from 'react';
import { useInstall } from '../install';
import { usePrefs } from '../prefs';

function InstallIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path d="M12 3.5v11M7.5 10l4.5 4.5 4.5-4.5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 16.5v1.5a2.5 2.5 0 0 0 2.5 2.5h9a2.5 2.5 0 0 0 2.5-2.5v-1.5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export function InstallButton({ compact = false }: { compact?: boolean }) {
  const { t } = usePrefs();
  const { mode, install } = useInstall();
  const [hint, setHint] = useState(false);
  if (mode === 'none') return null;

  const onClick = () => {
    if (mode === 'prompt') void install();
    else setHint((open) => !open);
  };

  return (
    <div className="install">
      <button
        type="button"
        className={compact ? 'icon-btn' : 'install-btn'}
        aria-label={t('installApp')}
        title={t('installApp')}
        aria-expanded={mode === 'ios' ? hint : undefined}
        onClick={onClick}
      >
        <InstallIcon />
        {!compact && <span>{t('installApp')}</span>}
      </button>
      {hint && (
        <div className="install-hint" role="status">
          <p>{t('installIosHint')}</p>
          <button type="button" className="btn sm" onClick={() => setHint(false)}>{t('installClose')}</button>
        </div>
      )}
    </div>
  );
}

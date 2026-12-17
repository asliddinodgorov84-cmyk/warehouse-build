import { useEffect } from 'react';
import { Logo } from './Logo';
import { usePrefs } from '../prefs';

// The whole sequence lives in CSS (≤ 2.5 s). This timer only unmounts it;
// the CSS also hides it on its own, so a stuck timer never blocks the app.
export function Splash({ onDone }: { onDone: () => void }) {
  const { t } = usePrefs();
  useEffect(() => {
    const timer = window.setTimeout(onDone, 2500);
    return () => window.clearTimeout(timer);
  }, [onDone]);

  return (
    <button type="button" className="splash" aria-label={t('skipIntro')} onClick={onDone}>
      <span className="splash-logo"><Logo size={88} /></span>
      <span className="splash-name">{t('brand')}</span>
    </button>
  );
}

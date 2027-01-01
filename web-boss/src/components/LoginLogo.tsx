import { useEffect, useState } from 'react';
import { prefersReducedMotion } from '../motion';
import { usePrefs } from '../prefs';

const INTRO_KEY = 'wh_logo_intro';
const ASSEMBLE_MS = 1120;
const REVEAL_MS = 280;

function introAlreadyPlayed() {
  try {
    return sessionStorage.getItem(INTRO_KEY) === '1';
  } catch {
    return false;
  }
}

function markIntroPlayed() {
  try {
    sessionStorage.setItem(INTRO_KEY, '1');
  } catch {
    /* private mode: the next visit can show the static logo */
  }
}

export function LoginLogo({ size = 68 }: { size?: number }) {
  const { t } = usePrefs();
  const [play] = useState(() => !prefersReducedMotion() && !introAlreadyPlayed());
  const [phase, setPhase] = useState<'play' | 'reveal' | 'static'>(() => (play ? 'play' : 'static'));

  useEffect(() => {
    if (!play) return;
    const assemble = window.setTimeout(() => {
      markIntroPlayed();
      setPhase('reveal');
    }, ASSEMBLE_MS);
    const settle = window.setTimeout(() => setPhase('static'), ASSEMBLE_MS + REVEAL_MS);
    return () => {
      window.clearTimeout(assemble);
      window.clearTimeout(settle);
    };
  }, [play]);

  function skip() {
    markIntroPlayed();
    setPhase('static');
  }

  const mark = (
    <svg className="logo-mark" viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
      <path className="logo-part logo-roof" d="M4 28 32 9l28 19" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <path className="logo-part logo-body" d="M8 27 32 11l24 16v25a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4z" fill="currentColor" />
      <rect className="logo-part logo-door" x="21" y="34" width="22" height="22" rx="2" fill="var(--logo-door, #8e8e93)" />
      <path className="logo-part logo-slats" d="M21 41.5h22M21 48.5h22" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );

  const playing = phase === 'play';

  return (
    <div className={`login-logo is-${phase}`}>
      {playing ? (
        <button type="button" className="login-logo-hit" onClick={skip} aria-label={t('skipLogo')}>
          <span className="logo-glow" aria-hidden="true" />
          {mark}
        </button>
      ) : (
        <div className="login-logo-hit">
          <span className="logo-glow" aria-hidden="true" />
          {mark}
        </div>
      )}
      {playing ? (
        <button type="button" className="logo-skip" onClick={skip}>{t('skipLogo')}</button>
      ) : null}
    </div>
  );
}

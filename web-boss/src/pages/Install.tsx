import qrcode from 'qrcode-generator';
import { useMemo, useState } from 'react';
import { InstallButton } from '../components/InstallButton';
import { Logo } from '../components/Logo';
import { Toggles } from '../components/Toggles';
import { usePrefs } from '../prefs';

const QUIET = 4;

function QrCode({ text, label }: { text: string; label: string }) {
  const { size, path } = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const count = qr.getModuleCount();
    let d = '';
    for (let row = 0; row < count; row += 1) {
      for (let col = 0; col < count; col += 1) {
        if (qr.isDark(row, col)) d += `M${col + QUIET} ${row + QUIET}h1v1h-1z`;
      }
    }
    return { size: count + QUIET * 2, path: d };
  }, [text]);
  return (
    <svg className="qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#ffffff" />
      <path d={path} fill="#000000" />
    </svg>
  );
}

export function InstallPage() {
  const { t } = usePrefs();
  const link = `${window.location.origin}/`;
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      const field = document.createElement('textarea');
      field.value = link;
      document.body.appendChild(field);
      field.select();
      document.execCommand('copy');
      field.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2400);
  };

  return (
    <div className="install-page">
      <div className="bg-drift" aria-hidden="true"><span /><span /><span /></div>
      <div className="login-top"><Toggles /></div>
      <main className="install-card panel">
        <div className="install-brand"><Logo size={44} /><b>{t('brand')}</b></div>
        <h1>{t('installTitle')}</h1>
        <p className="muted">{t('installLead')}</p>
        <QrCode text={link} label={`${t('installLink')}: ${link}`} />
        <div className="install-link">
          <span className="kicker">{t('installLink')}</span>
          <a href={link}>{link.replace(/^https?:\/\//, '').replace(/\/$/, '')}</a>
        </div>
        <button type="button" className="btn wide" onClick={() => void copy()} aria-live="polite">
          {copied ? t('installCopied') : t('installCopy')}
        </button>
        <InstallButton />
        <div className="install-steps">
          <section>
            <h3>{t('installAndroid')}</h3>
            <p className="muted">{t('installAndroidSteps')}</p>
          </section>
          <section>
            <h3>{t('installIphone')}</h3>
            <p className="muted">{t('installIphoneSteps')}</p>
          </section>
        </div>
        <a className="btn ghost wide" href="/">{t('installOpen')}</a>
      </main>
    </div>
  );
}

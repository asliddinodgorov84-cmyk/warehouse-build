import { FormEvent, useEffect, useState } from 'react';
import { loadSettings, saveSettings } from '../api';
import { usePrefs } from '../prefs';
import { Sheet, errorText } from './ui';

export function Settings({ token, open, onClose, toast }: {
  token: string;
  open: boolean;
  onClose: () => void;
  toast: (text: string) => void;
}) {
  const { t } = usePrefs();
  const [time, setTime] = useState('20:00');
  const [tz, setTz] = useState('Asia/Dushanbe');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    let alive = true;
    void (async () => {
      try {
        const settings = await loadSettings(token);
        if (!alive) return;
        setTime(settings.daily_report_time);
        setTz(settings.daily_report_tz);
        setError('');
      } catch (err) {
        if (alive) setError(errorText(err, t('error')));
      }
    })();
    return () => { alive = false; };
  }, [open, token, t]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await saveSettings(token, time);
      toast(t('settingsSaved'));
      onClose();
    } catch (err) {
      setError(errorText(err, t('error')));
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;
  return (
    <Sheet title={t('settingsTitle')} onClose={onClose} menu>
      <form className="form" onSubmit={onSubmit}>
        <p className="muted">{t('settingsDailyHint')}</p>
        <label className="field">
          <span>{t('settingsDailyTime')}</span>
          <input type="time" value={time} onChange={(event) => setTime(event.target.value || '20:00')} required />
        </label>
        <p className="muted">{t('settingsDailyTz', { tz })}</p>
        {error && <p className="err">{error}</p>}
        <button className="btn" disabled={busy}>{busy ? <i className="btn-spin" /> : t('save')}</button>
      </form>
    </Sheet>
  );
}

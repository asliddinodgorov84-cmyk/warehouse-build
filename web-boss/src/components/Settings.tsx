import { FormEvent, useEffect, useState } from 'react';
import { get, loadSettings, saveSettings, send } from '../api';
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
  const [staffUser, setStaffUser] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [audit, setAudit] = useState<{ id: number; action: string; entity: string; created_at: string }[]>([]);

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
        const rows = await get(token, '/ledger/audit-logs?limit=12');
        if (alive && Array.isArray(rows)) setAudit(rows);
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
      <form className="form" onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setError('');
        try {
          await send(token, 'POST', '/staff', { username: staffUser, full_name: staffName, password: staffPassword });
          setStaffUser('');
          setStaffName('');
          setStaffPassword('');
          toast(t('staffAdded'));
        } catch (err) {
          setError(errorText(err, t('error')));
        } finally {
          setBusy(false);
        }
      }}>
        <h2>{t('staffTitle')}</h2>
        <p className="muted">{t('staffHint')}</p>
        <label className="field"><span>{t('staffUser')}</span><input value={staffUser} onChange={(event) => setStaffUser(event.target.value)} required /></label>
        <label className="field"><span>{t('staffName')}</span><input value={staffName} onChange={(event) => setStaffName(event.target.value)} required /></label>
        <label className="field"><span>{t('staffPassword')}</span><input type="password" value={staffPassword} onChange={(event) => setStaffPassword(event.target.value)} minLength={8} required autoComplete="new-password" /></label>
        <button className="btn" disabled={busy}>{t('staffAdd')}</button>
      </form>
      <section>
        <h2>{t('auditTitle')}</h2>
        {audit.length === 0 ? <p className="muted">{t('auditEmpty')}</p> : (
          <ul className="list">
            {audit.map((row) => (
              <li key={row.id}><b>{row.action}</b><span className="sub">{row.entity} · {row.created_at}</span></li>
            ))}
          </ul>
        )}
      </section>
    </Sheet>
  );
}

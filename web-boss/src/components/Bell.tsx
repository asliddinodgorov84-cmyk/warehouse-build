import { useState } from 'react';
import { Desk, send } from '../api';
import { usePrefs } from '../prefs';
import { bags, dateTime } from '../pages/format';
import { Empty, Sheet, errorText } from './ui';

export function Bell({ desk, token, onChanged, toast }: { desk: Desk | null; token: string; onChanged: () => void; toast: (text: string) => void }) {
  const { t } = usePrefs();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);
  const alerts = desk?.alerts ?? [];
  const fresh = alerts.filter((row) => !row.seen_at).length;

  async function markSeen(id: number) {
    setBusy(id);
    try {
      await send(token, 'POST', `/alerts/${id}/seen`);
      onChanged();
    } catch (err) {
      toast(errorText(err, t('error')));
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <button type="button" className="icon-btn" aria-label={t('alertsTitle')} title={t('alertsTitle')} onClick={() => setOpen(true)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" />
          <path d="M10.3 20a1.9 1.9 0 0 0 3.4 0" />
        </svg>
        {fresh > 0 && <span className="badge">{fresh}</span>}
      </button>
      {open && (
        <Sheet title={t('alertsTitle')} onClose={() => setOpen(false)} menu>
          {alerts.length === 0 && <Empty text={t('noAlerts')} />}
          <ul className="list">
            {alerts.map((row) => {
              const factor = Number(row.conversion_factor || 20);
              const id = Number(row.id);
              return (
                <li key={id}>
                  <div>
                    <b>{t('lowStockTitle')}</b>
                    <small className="muted">
                      {t('alertLow', {
                        name: row.product_name,
                        left: `${bags(Number(row.stock_ton) * factor)} ${t('bags')}`,
                        min: `${bags(Number(row.min_ton) * factor)} ${t('bags')}`,
                      })}
                      {' · '}{dateTime(row.created_at)}
                    </small>
                  </div>
                  <div className="end">
                    {row.seen_at
                      ? <span className="pill">{t('markSeen')}</span>
                      : <button type="button" className="btn soft sm" disabled={busy === id} onClick={() => markSeen(id)}>{t('markSeen')}</button>}
                  </div>
                </li>
              );
            })}
          </ul>
        </Sheet>
      )}
    </>
  );
}

import { useState } from 'react';
import { Desk, send } from '../api';
import { usePrefs } from '../prefs';
import { bags, dateTime, shownBrand } from '../pages/format';
import { Empty, Sheet, errorText } from './ui';
import { tajikNotice } from '../tajik';
import { uzbekNotice } from '../uzbek';

type NoticeKind = 'stock' | 'owner';

export function Bell({ desk, token, onChanged, toast, onOpenReport }: {
  desk: Desk | null;
  token: string;
  onChanged: () => void;
  toast: (text: string) => void;
  onOpenReport?: (day: string) => void;
}) {
  const { t, lang } = usePrefs();
  const shown = (text: string) => (lang === 'tg' ? tajikNotice(text) : lang === 'uz' ? uzbekNotice(text) : text);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const alerts = desk?.alerts ?? [];
  const notices = desk?.notices ?? [];
  const fresh = alerts.filter((row) => !row.seen_at).length + notices.filter((row) => !row.seen_at).length;

  async function markSeen(kind: NoticeKind, id: number) {
    setBusy(`${kind}-${id}`);
    try {
      await send(token, 'POST', kind === 'stock' ? `/alerts/${id}/seen` : `/notices/${id}/seen`);
      onChanged();
    } catch (err) {
      toast(errorText(err, t('error')));
    } finally {
      setBusy(null);
    }
  }

  function payloadOf(row: Record<string, unknown>) {
    const raw = row.payload;
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, string>;
    if (typeof raw === 'string') {
      try { return JSON.parse(raw) as Record<string, string>; } catch { return {}; }
    }
    return {};
  }

  function openDaily(row: Record<string, unknown>) {
    const day = String(payloadOf(row).date || '').slice(0, 10);
    if (day && onOpenReport) {
      setOpen(false);
      onOpenReport(day);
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
          {alerts.length === 0 && notices.length === 0 && <Empty text={t('noAlerts')} />}
          <ul className="list">
            {notices.map((row) => {
              const id = Number(row.id);
              const daily = row.notice_type === 'daily_report';
              return (
                <li key={`n-${id}`} className={row.seen_at ? undefined : 'unread'}>
                  <div>
                    <b>{shown(row.title || '') || t('dailyReportTitle')}</b>
                    <small className="muted" style={{ whiteSpace: 'pre-wrap' }}>
                      {shown(String(row.body || ''))}
                      {' · '}{dateTime(row.created_at)}
                    </small>
                  </div>
                  <div className="end" style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-end' }}>
                    {daily && onOpenReport && (
                      <button type="button" className="btn sm" onClick={() => openDaily(row)}>{t('openDayReport')}</button>
                    )}
                    {row.seen_at
                      ? <span className="pill">{t('markSeen')}</span>
                      : (
                        <button type="button" className="btn soft sm" disabled={busy === `owner-${id}`} onClick={() => void markSeen('owner', id)}>
                          {t('markSeen')}
                        </button>
                      )}
                  </div>
                </li>
              );
            })}
            {alerts.map((row) => {
              const factor = Number(row.conversion_factor || 20);
              const id = Number(row.id);
              return (
                <li key={`a-${id}`} className={row.seen_at ? undefined : 'unread'}>
                  <div>
                    <b>{t('lowStockTitle')}</b>
                    <small className="muted">
                      {t('alertLow', {
                        name: shownBrand(row.product_name, row),
                        left: `${bags(Number(row.stock_ton) * factor)} ${t('bags')}`,
                        min: `${bags(Number(row.min_ton) * factor)} ${t('bags')}`,
                      })}
                      {' · '}{dateTime(row.created_at)}
                    </small>
                  </div>
                  <div className="end">
                    {row.seen_at
                      ? <span className="pill">{t('markSeen')}</span>
                      : <button type="button" className="btn soft sm" disabled={busy === `stock-${id}`} onClick={() => void markSeen('stock', id)}>{t('markSeen')}</button>}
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

import { useEffect, useState } from 'react';
import { Desk, Row, get } from '../api';
import { Empty } from '../components/ui';
import { usePrefs } from '../prefs';
import { bags, localDay, money, shownHours, tons } from './format';
import { downloadCsv, downloadExcel } from '../exportTable';

export function Loaders({ desk, token }: { desk: Desk; token: string }) {
  const { t } = usePrefs();
  const today = localDay();
  const monthStart = `${today.slice(0, 7)}-01`;
  const [dayRows, setDayRows] = useState<Row[]>([]);
  const [monthRows, setMonthRows] = useState<Row[]>([]);
  useEffect(() => {
    get(token, `/loader-report?from=${today}&to=${today}`).then((data) => setDayRows(Array.isArray(data) ? data : [])).catch(() => setDayRows([]));
    get(token, `/loader-report?from=${monthStart}&to=${today}`).then((data) => setMonthRows(Array.isArray(data) ? data : [])).catch(() => setMonthRows([]));
  }, [token, today, monthStart, desk.sales.length]);
  const rows: Row[] = desk.productivity;
  return (
    <div className="page">
      <div className="page-head">
        <h1>{t('loadersTitle')}</h1>
        <div className="export-actions">
          <button type="button" className="btn soft sm" onClick={() => downloadCsv('gruzchiki.csv', [t('personName'), t('tonsLong'), t('hours'), t('earned')], rows.map((row) => [row.full_name || row.loader_name || row.name, row.total_tons, row.total_hours, row.total_earnings]))}>{t('exportCsv')}</button>
          <button type="button" className="btn soft sm" onClick={() => downloadExcel('gruzchiki.xls', [t('personName'), t('tonsLong'), t('hours'), t('earned')], rows.map((row) => [row.full_name || row.loader_name || row.name, row.total_tons, row.total_hours, row.total_earnings]))}>{t('exportExcel')}</button>
        </div>
      </div>
      <section className="panel">
        <h2>{t('loaderPaidDay')}</h2>
        {dayRows.length === 0 ? <Empty text={t('noLoaders')} /> : (
          <ul className="list">
            {dayRows.map((row) => (
              <li key={`day-${row.loader_name}`}><b>{row.loader_name}</b><span className="end">{bags(row.bags)} {t('bags')} · {money(row.pay)} {t('sum')}</span></li>
            ))}
          </ul>
        )}
        <h2>{t('loaderPaidPeriod')}</h2>
        {monthRows.length === 0 ? <Empty text={t('noLoaders')} /> : (
          <ul className="list">
            {monthRows.map((row) => (
              <li key={`month-${row.loader_name}`}><b>{row.loader_name}</b><span className="end">{bags(row.bags)} {t('bags')} · {money(row.pay)} {t('sum')}</span></li>
            ))}
          </ul>
        )}
      </section>
      {rows.length > 0 && <section className="panel">
        <h2>{t('loadersMonth')}</h2>
        {(
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t('personName')}</th>
                  <th className="num">{t('tonsLong')}</th>
                  <th className="num">{t('bagsLong')}</th>
                  <th className="num">{t('hours')}</th>
                  <th className="num">{t('earned')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr key={row.loader_id ?? row.id ?? index}>
                    <td>{row.full_name || row.loader_name || row.name || '—'}</td>
                    <td className="num">{tons(row.total_tons)}</td>
                    <td className="num">{bags(Number(row.total_pcs || 0))}</td>
                    <td className="num">{shownHours(row.total_hours)}</td>
                    <td className="num"><b>{money(row.total_earnings)} {t('sum')}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>}
    </div>
  );
}

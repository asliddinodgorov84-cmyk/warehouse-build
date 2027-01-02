import { Desk, Row } from '../api';
import { Empty } from '../components/ui';
import { usePrefs } from '../prefs';
import { bags, money, shownHours, tons } from './format';
import { downloadCsv, downloadExcel } from '../exportTable';

export function Loaders({ desk }: { desk: Desk }) {
  const { t } = usePrefs();
  const rows: Row[] = desk.productivity.length
    ? desk.productivity
    : desk.loaders.map((row) => ({ ...row, total_tons: 0, total_hours: 0, total_earnings: 0 }));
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
        <h2>{t('loadersMonth')}</h2>
        {rows.length === 0 ? <Empty text={t('noLoaders')} /> : (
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
      </section>
    </div>
  );
}

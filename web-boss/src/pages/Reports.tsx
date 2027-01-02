import { CSSProperties, useEffect, useState } from 'react';
import { Row } from '../api';
import { Bars, BarPoint } from '../components/Bars';
import { Empty, PageProps, Seg, useRemote } from '../components/ui';
import { useCountUp } from '../motion';
import { usePrefs } from '../prefs';
import { isScenarioRow } from '../scenarioFilter';
import { bags, localDay, money, shownBrand, shownDay, tons } from './format';
import { downloadCsv, downloadExcel } from '../exportTable';

type Period = 'day' | 'month';

function Figure({ label, value, format, hint, delay }: { label: string; value: number; format: (n: number) => string; hint?: string; delay: number }) {
  const shown = useCountUp(value, delay);
  return (
    <article className="card" style={{ animationDelay: `${delay}ms` }}>
      <span>{label}</span>
      <strong>{format(shown)}</strong>
      {hint && <span>{hint}</span>}
    </article>
  );
}

export function periodRange(period: Period, day: string, month: string) {
  if (period === 'day') return { from: day, to: day };
  const [year, mon] = month.split('-').map(Number);
  const last = new Date(year, mon, 0).getDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` };
}

export function Reports({ token, reportDay }: PageProps & { reportDay?: string }) {
  const { t, lang } = usePrefs();
  const [period, setPeriod] = useState<Period>('day');
  const [day, setDay] = useState(reportDay || localDay());
  const [month, setMonth] = useState((reportDay || localDay()).slice(0, 7));

  useEffect(() => {
    if (!reportDay) return;
    setDay(reportDay);
    setPeriod('day');
    setMonth(reportDay.slice(0, 7));
  }, [reportDay]);
  const { from, to } = periodRange(period, day, month);
  const [data, loading] = useRemote<Row>(token, `/ledger/summary?from=${from}&to=${to}`, { brands: [], days: [] });
  const brands = (data.brands as Row[] || []).filter((row) => !isScenarioRow(row));
  const hidden = new Set((data.brands as Row[] || []).filter(isScenarioRow).map((row) => Number(row.product_id)));
  const factor = new Map(brands.map((row) => [Number(row.product_id), Number(row.conversion_factor || 20)]));
  const total = (field: string) => brands.reduce((sum, row) => sum + Number(row[field] || 0), 0);
  const revenue = total('revenue');
  const cost = total('cost');
  const profit = total('profit');
  const loaderPay = total('loader_pay');
  const soldBags = brands.reduce((sum, row) => sum + Number(row.qty_ton || 0) * Number(row.conversion_factor || 20), 0);
  const writeoffBags = brands.reduce((sum, row) => sum + Number(row.writeoff_ton || 0) * Number(row.conversion_factor || 20), 0);
  const sold = brands.filter((row) => Number(row.sales_count) > 0);
  const missingCost = sold.filter((row) => row.avg_cost_ton == null);

  const days: BarPoint[] = [];
  if (period === 'month') {
    const last = Number(to.slice(8));
    for (let d = 1; d <= last; d += 1) {
      const key = `${month}-${String(d).padStart(2, '0')}`;
      const rows = (data.days as Row[] || []).filter((row) => row.day === key && !hidden.has(Number(row.product_id)));
      const value = rows.reduce((sum, row) => sum + Number(row.qty_ton || 0) * (factor.get(Number(row.product_id)) || 20), 0);
      days.push({ label: String(d), value, caption: value ? bags(value) : '' });
    }
  }

  return (
    <div className="page">
      <div className="panel-head">
        <div className="page-head"><h1>{t('reportsTitle')}</h1><p className="muted">{from === to ? shownDay(from) : `${shownDay(from)} — ${shownDay(to)}`}</p></div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Seg value={period} onChange={setPeriod} options={[{ value: 'day', label: t('day') }, { value: 'month', label: t('month') }]} />
          {period === 'day'
            ? <input type="date" value={day} onChange={(event) => setDay(event.target.value || localDay())} style={{ width: 170, minHeight: 40 }} />
            : <input type="month" value={month} onChange={(event) => setMonth(event.target.value || localDay().slice(0, 7))} style={{ width: 170, minHeight: 40 }} />}
          <div className="export-actions">
            <button type="button" className="btn soft sm" onClick={() => downloadCsv(`otchet-${from}-${to}.csv`, [t('brandCol'), t('soldQty'), t('revenue'), t('cost'), t('profit')], sold.map((row) => [shownBrand(row.product_name, row), row.qty_ton, row.revenue, row.cost, row.profit]))}>{t('exportCsv')}</button>
            <button type="button" className="btn soft sm" onClick={() => downloadExcel(`otchet-${from}-${to}.xls`, [t('brandCol'), t('soldQty'), t('revenue'), t('cost'), t('loaderPay'), t('profit')], sold.map((row) => [shownBrand(row.product_name, row), row.qty_ton, row.revenue, row.cost, row.loader_pay, row.profit]))}>{t('exportExcel')}</button>
          </div>
        </div>
      </div>

      <section className="cards" key={`${from}-${to}`}>
        <Figure label={t('revenue')} value={revenue} delay={0} format={(n) => `${money(n)} ${t('sum')}`} hint={`${t('paidPart')}: ${money(total('paid'))}${lang === 'tg' ? ` ${t('sum')}` : ''} · ${t('creditPart')}: ${money(total('credit'))}${lang === 'tg' ? ` ${t('sum')}` : ''}`} />
        <Figure label={t('profit')} value={profit} delay={120} format={(n) => `${money(n)} ${t('sum')}`} hint={`${t('cost')}: ${money(cost)} ${t('sum')} · ${t('loaderPay')}: ${money(loaderPay)} ${t('sum')}`} />
        <Figure label={period === 'day' ? t('loaderPaidDay') : t('loaderPaidPeriod')} value={loaderPay} delay={180} format={(n) => `${money(n)} ${t('sum')}`} />
        <Figure label={t('soldQty')} value={soldBags} delay={240} format={(n) => `${bags(Math.round(n))} ${t('bags')}`} hint={`${tons(total('qty_ton'))} ${t('tons')} · ${t('salesCount')}: ${total('sales_count')}`} />
        <Figure label={t('writtenOff')} value={writeoffBags} delay={360} format={(n) => `${bags(Math.round(n))} ${t('bags')}`} />
      </section>

      {period === 'month' && (
        <section className="panel" style={{ '--bars-delay': '0.2s' } as CSSProperties} key={month}>
          <h2>{t('soldQty')}, {t('bags')}</h2>
          <Bars points={days} ariaLabel={t('soldQty')} />
        </section>
      )}

      <section className="panel">
        <h2>{t('profitByBrand')}</h2>
        {!loading && sold.length === 0 && <Empty text={t('noReport')} />}
        {sold.length > 0 && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t('brandCol')}</th>
                  <th className="num">{t('soldQty')}</th>
                  <th className="num">{t('revenue')}</th>
                  <th className="num">{t('avgCost')}</th>
                  <th className="num">{t('cost')}</th>
                  <th className="num">{t('profit')}</th>
                  <th className="num">{t('margin')}</th>
                </tr>
              </thead>
              <tbody>
                {sold.map((row) => {
                  const perTon = Number(row.conversion_factor || 20);
                  const hasCost = row.avg_cost_ton != null;
                  const margin = hasCost && Number(row.cost) > 0 ? (Number(row.profit) / Number(row.cost)) * 100 : null;
                  return (
                    <tr key={row.product_id}>
                      <td>{shownBrand(row.product_name, row)}</td>
                      <td className="num">{bags(Number(row.qty_ton) * perTon)} {t('bags')}</td>
                      <td className="num">{money(row.revenue)}</td>
                      <td className="num">{hasCost ? money(Number(row.avg_cost_ton) / perTon) : '—'}</td>
                      <td className="num">{hasCost ? money(row.cost) : '—'}</td>
                      <td className="num"><b>{hasCost ? money(row.profit) : '—'}</b></td>
                      <td className="num">{margin == null ? '—' : `${margin.toFixed(1)}%`}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {missingCost.length > 0 && <p className="muted">{t('noCostWarn')}: {missingCost.map((row) => shownBrand(row.product_name, row)).join(', ')}</p>}
        <p className="muted">{t('costNote')}</p>
      </section>
    </div>
  );
}

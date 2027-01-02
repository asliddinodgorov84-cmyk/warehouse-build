import { CSSProperties } from 'react';
import { Desk } from '../api';
import { BarPoint, Bars } from '../components/Bars';
import { useCountUp } from '../motion';
import { usePrefs } from '../prefs';
import { bags, bagsPerTon, dayKey, lastDays, localDay, money, partyIndex, productIndex, shownBrand, shownDay, sum } from './format';

function Metric({ label, value, hint, delayMs, format }: {
  label: string;
  value: number;
  hint: string;
  delayMs: number;
  format: (n: number) => string;
}) {
  const shown = useCountUp(value, delayMs);
  return (
    <article className={delayMs === 450 ? 'card metric glow' : 'card metric'} style={{ animationDelay: `${delayMs}ms` }}>
      <span>{label}</span>
      <strong>{format(shown)}</strong>
      <span>{hint}</span>
    </article>
  );
}

export function debtLeft(row: Record<string, any>) {
  if (row.remain_money != null) return Number(row.remain_money);
  return Number(row.amount_money || 0);
}

export function Overview({ desk, name }: { desk: Desk; name: string }) {
  const { t } = usePrefs();
  const today = localDay();
  const products = productIndex(desk);
  const buyers = partyIndex(desk.buyers);
  const perTon = (productId: unknown) => bagsPerTon(products.get(Number(productId)));
  const live = desk.sales.filter((row) => row.status !== 'cancelled');
  const sales = live.filter((row) => dayKey(row.doc_date) === today);
  const paid = sales.filter((row) => !row.debt_id);
  const stockBags = desk.stock.reduce((total, row) => total + Math.max(0, Number(row.stock_ton || 0)) * perTon(row.product_id), 0);
  const debts = desk.openDebts.length ? desk.openDebts : desk.overdue;
  const lateCount = desk.overdue.length;
  const points: BarPoint[] = lastDays(7).map((key) => {
    const rows = live.filter((row) => dayKey(row.doc_date) === key);
    const value = rows.reduce((total, row) => total + Number(row.qty_ton || 0) * perTon(row.product_id), 0);
    return { label: key.slice(8), value, caption: `${bags(value)}`, hint: money(sum(rows, 'total_amount')) };
  });
  const alerts = desk.alerts.slice(0, 3);

  return (
    <div className="board">
      <p className="board-hello">{t('hello', { name })}</p>
      <p className="board-date muted">{t('today')} · {shownDay(today)}</p>

      {alerts.map((row) => {
        const factor = Number(row.conversion_factor || 20);
        return (
          <div className="alert-strip" key={row.id}>
            {t('alertLow', {
              name: shownBrand(row.product_name, products.get(Number(row.product_id))),
              left: `${bags(Number(row.stock_ton) * factor)} ${t('bags')}`,
              min: `${bags(Number(row.min_ton) * factor)} ${t('bags')}`,
            })}
          </div>
        );
      })}

      <section className="cards metric-row">
        <Metric
          label={t('cashToday')}
          value={sum(paid, 'total_amount')}
          hint={paid.length ? t('cashHint', { n: paid.length }) : t('cashNone')}
          delayMs={450}
          format={(n) => `${money(n)} ${t('sum')}`}
        />
        <Metric
          label={t('stockTotal')}
          value={stockBags}
          hint={desk.stock.length ? t('stockHint', { n: desk.stock.length }) : t('stockNone')}
          delayMs={650}
          format={(n) => `${bags(Math.round(n))} ${t('bags')}`}
        />
        <Metric
          label={t('debtsTotal')}
          value={debts.reduce((total, row) => total + debtLeft(row), 0)}
          hint={debts.length ? t('debtsHint', { n: debts.length, late: lateCount }) : t('debtsNone')}
          delayMs={850}
          format={(n) => `${money(n)} ${t('sum')}`}
        />
      </section>

      <section className="panel board-chart" style={{ '--bars-delay': '1.15s' } as CSSProperties}>
        <h2>{t('weekChart')}</h2>
        <Bars points={points} ariaLabel={t('weekChart')} />
      </section>

      <div className="grid-2 board-lists">
        <section className="panel">
          <h2>{t('soldToday')}</h2>
          <ul className="list">
            {sales.length === 0 && <li className="empty">{t('noSalesToday')}</li>}
            {sales.map((row) => (
              <li key={row.id}>
                <div>
                  <b>{buyers.get(Number(row.buyer_id)) || '—'}</b>
                  <span className="sub">{shownBrand(products.get(Number(row.product_id))?.name, products.get(Number(row.product_id))) || '—'}</span>
                </div>
                <div className="end">
                  <b>{bags(Number(row.qty_ton) * perTon(row.product_id))} {t('bags')}</b>
                  <span className="sub">{money(row.total_amount)} {t('sum')}</span>
                </div>
                <span className={row.debt_id ? 'pill strong' : 'pill'}>{row.debt_id ? t('credit') : t('paid')}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="panel">
          <h2>{t('overdue')}</h2>
          <ul className="list">
            {desk.overdue.length === 0 && <li className="empty">{t('noOverdue')}</li>}
            {desk.overdue.map((row) => (
              <li key={row.id} className="late">
                <div>
                  <b>{row.buyer_name || '—'}</b>
                  <span className="sub">{shownDay(row.due_at)}</span>
                </div>
                <b className="end">{money(row.amount_money)} {t('sum')}</b>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

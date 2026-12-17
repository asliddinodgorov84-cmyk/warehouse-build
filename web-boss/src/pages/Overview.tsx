import { CSSProperties } from 'react';
import { Desk } from '../api';
import { Bars, SalePoint } from '../components/Bars';
import { useCountUp } from '../motion';
import { dayKey, lastDays, localDay, money, sum } from './format';

function Metric({ label, value, hint, delayMs, format }: {
  label: string;
  value: number;
  hint: string;
  delayMs: number;
  format: (n: number) => string;
}) {
  const shown = useCountUp(value, delayMs);
  return (
    <article className="card metric" style={{ animationDelay: `${delayMs}ms` }}>
      <span>{label}</span>
      <strong>{format(shown)}</strong>
      <span>{hint}</span>
    </article>
  );
}

function weekPoints(desk: Desk): SalePoint[] {
  const buyers = new Map(desk.buyers.map((row) => [Number(row.id), String(row.name)]));
  const products = new Map(desk.products.map((row) => [Number(row.id), String(row.name)]));
  const live = desk.sales.filter((row) => row.status !== 'cancelled');
  let prev: number | null = null;
  return lastDays(7).map((key) => {
    const rows = live.filter((row) => dayKey(row.doc_date) === key);
    const top = rows.slice().sort((a, b) => Number(b.qty_ton || 0) - Number(a.qty_ton || 0))[0];
    const tons = sum(rows, 'qty_ton');
    const point = {
      label: key.slice(5),
      tons,
      amount: sum(rows, 'total_amount'),
      where: top ? buyers.get(Number(top.buyer_id)) || '—' : '—',
      what: top ? products.get(Number(top.product_id)) || '—' : '—',
      delta: prev == null ? null : tons - prev,
    };
    prev = tons;
    return point;
  });
}

export function Overview({ desk, name }: { desk: Desk; name: string }) {
  const today = localDay();
  const sales = desk.sales.filter((row) => row.status !== 'cancelled' && dayKey(row.doc_date) === today);
  const paid = sales.filter((row) => !row.debt_id);
  const products = new Map(desk.products.map((row) => [Number(row.id), String(row.name)]));
  const sold = sales.map((row) => ({
    id: String(row.id),
    name: products.get(Number(row.product_id)) || 'Товар',
    tons: Number(row.qty_ton || 0),
    debt: Boolean(row.debt_id),
  }));
  const stock = [...desk.stock].sort((a, b) => Number(b.stock_ton || 0) - Number(a.stock_ton || 0));
  const debts = desk.openDebts.length ? desk.openDebts : desk.overdue;

  return (
    <div className="board">
      <p className="board-hello">Ассалому алейкум, {name}</p>
      <p className="board-date muted">Сегодня · {today}</p>

      <section className="cards metric-row">
        <Metric
          label="Касса за сегодня"
          value={sum(paid, 'total_amount')}
          hint={paid.length ? `оплачено продаж: ${paid.length}` : 'оплат сегодня нет'}
          delayMs={450}
          format={(n) => `${money(Math.round(n))} сум`}
        />
        <Metric
          label="Остаток товара"
          value={sum(desk.stock, 'stock_ton')}
          hint={desk.stock.length ? `позиций: ${desk.stock.length}` : 'данных об остатке нет'}
          delayMs={650}
          format={(n) => `${n.toFixed(3)} т`}
        />
        <Metric
          label="Долги"
          value={sum(debts, 'amount_money')}
          hint={debts.length ? `открыто: ${debts.length}, просрочено: ${desk.overdue.length}` : 'открытых долгов нет'}
          delayMs={850}
          format={(n) => `${money(Math.round(n))} сум`}
        />
      </section>

      <section className="panel board-chart" style={{ '--bars-delay': '1.15s' } as CSSProperties}>
        <h2>Продажи за 7 дней, т</h2>
        <Bars points={weekPoints(desk)} />
      </section>

      <div className="glance board-lists">
        <section className="panel">
          <h2>Продано сегодня</h2>
          <strong>{sum(sales, 'qty_ton').toFixed(3)} т</strong>
          <ul>
            {sold.length === 0 && <li>Савдо йоқ</li>}
            {sold.map((row) => (
              <li key={row.id}><b>{row.name}</b><span>{row.tons.toFixed(3)} т · {row.debt ? "to'lanmadi" : "to'landi"}</span></li>
            ))}
          </ul>
        </section>
        <section className="panel">
          <h2>Остаток</h2>
          <strong>{sum(desk.stock, 'stock_ton').toFixed(3)} т</strong>
          <ul>
            {stock.length === 0 && <li>Остатка нет</li>}
            {stock.map((row) => (
              <li key={String(row.product_id || row.id)}>
                <b>{row.name || row.product_name || 'Товар'}</b>
                <span>{Number(row.stock_ton || 0).toFixed(3)} т</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="panel">
          <h2>Просрочено</h2>
          <strong>{desk.overdue.length}</strong>
          <ul>
            {desk.overdue.length === 0 && <li>Муддати ўтган қарз йоқ</li>}
            {desk.overdue.map((row) => (
              <li key={String(row.id)}>
                <b>{row.buyer_name || 'Покупатель'}</b>
                <span>{Number(row.amount_ton || 0).toFixed(3)} т</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

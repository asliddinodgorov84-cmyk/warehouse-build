import { Desk } from '../api';
import { dayKey, localDay, sum } from './format';

export function Overview({ desk }: { desk: Desk }) {
  const today = localDay();
  const sales = desk.sales.filter((row) => row.status !== 'cancelled' && dayKey(row.doc_date) === today);
  const products = new Map(desk.products.map((row) => [Number(row.id), String(row.name)]));
  const sold = sales.map((row) => ({
    id: String(row.id),
    name: products.get(Number(row.product_id)) || 'Товар',
    tons: Number(row.qty_ton || 0),
  }));
  const stock = [...desk.stock].sort((a, b) => Number(b.stock_ton || 0) - Number(a.stock_ton || 0));

  return (
    <div className="glance">
      <section className="panel">
        <h2>Сегодня · {today}</h2>
        <strong>{sum(sales, 'qty_ton').toFixed(3)} т</strong>
        <ul>
          {sold.length === 0 && <li>Савдо йоқ</li>}
          {sold.map((row) => (
            <li key={row.id}><b>{row.name}</b><span>{row.tons.toFixed(3)} т</span></li>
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
  );
}

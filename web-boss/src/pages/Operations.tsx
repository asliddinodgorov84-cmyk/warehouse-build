import { Desk } from '../api';
import { DataTable } from '../components/DataTable';
import { dayKey, money, tons } from './format';

export function Operations({ desk }: { desk: Desk }) {
  const buyers = new Map(desk.buyers.map((row) => [Number(row.id), String(row.name)]));
  const rows: Record<string, any>[] = [
    ...desk.receipts.map((row) => ({ ...row, kind: 'Приход', id: `r${row.id}` })),
    ...desk.sales.map((row) => ({ ...row, kind: 'Продажа', id: `s${row.id}` })),
  ].sort((a: Record<string, any>, b: Record<string, any>) => String(b.doc_date).localeCompare(String(a.doc_date)));

  return (
    <section className="panel">
      <h2>Приходы и продажи</h2>
      <DataTable
        columns={[
          { key: 'kind', title: 'Тип' },
          { key: 'doc_number', title: 'Номер' },
          { key: 'doc_date', title: 'Дата', render: (row) => dayKey(row.doc_date) },
          { key: 'buyer_id', title: 'Харидор', render: (row) => row.kind === 'Продажа' ? (buyers.get(Number(row.buyer_id)) || '—') : '—' },
          { key: 'qty_ton', title: 'Тонны', render: (row) => tons(row.qty_ton) },
          { key: 'qty_pcs', title: 'Штуки', render: (row) => Number(row.qty_pcs || 0).toFixed(0) },
          { key: 'total_amount', title: 'Сумма', render: (row) => money(row.total_amount) },
          { key: 'pay', title: 'Тўлов', render: (row) => row.kind === 'Продажа' ? (row.debt_id ? "to'lanmadi" : "to'landi") : '—' },
          { key: 'status', title: 'Статус' },
        ]}
        rows={rows}
      />
    </section>
  );
}

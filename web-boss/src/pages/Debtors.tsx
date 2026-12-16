import { Desk } from '../api';
import { DataTable } from '../components/DataTable';
import { money, tons } from './format';

export function Debtors({ desk }: { desk: Desk }) {
  const rows = [
    ...desk.overdue.map((row) => ({ ...row, state: 'просрочен' })),
    ...desk.soon.filter((row) => !desk.overdue.some((item) => item.id === row.id)).map((row) => ({ ...row, state: 'в сроке' })),
  ];
  return (
    <section className="panel">
      <h2>Должники</h2>
      <DataTable
        columns={[
          { key: 'buyer_name', title: 'Кто' },
          { key: 'sale_doc_number', title: 'Документ' },
          { key: 'amount_ton', title: 'Тонны', render: (row) => tons(row.amount_ton) },
          { key: 'amount_money', title: 'Сумма', render: (row) => money(row.amount_money) },
          { key: 'due_at', title: 'Срок', render: (row) => new Date(row.due_at).toLocaleString('ru-RU') },
          { key: 'state', title: 'Статус', render: (row) => row.state },
        ]}
        rows={rows}
      />
      {desk.debtNotices.length > 0 && (
        <>
          <h2>Қарз хабарлари</h2>
          <DataTable
            columns={[
              { key: 'buyer_name', title: 'Ким' },
              { key: 'phone', title: 'Телефон' },
              { key: 'body', title: 'Хабар' },
            ]}
            rows={desk.debtNotices}
          />
        </>
      )}
    </section>
  );
}

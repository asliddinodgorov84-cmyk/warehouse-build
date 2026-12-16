import { Desk } from '../api';
import { DataTable } from '../components/DataTable';
import { money, tons } from './format';

export function Loaders({ desk }: { desk: Desk }) {
  const rows = desk.productivity.length
    ? desk.productivity
    : desk.loaders.map((row) => ({ ...row, total_tons: 0, total_hours: 0, total_earnings: 0 }));
  return (
    <section className="panel">
      <h2>Грузчики за месяц</h2>
      <DataTable
        columns={[
          { key: 'full_name', title: 'Имя' },
          { key: 'total_tons', title: 'Тонны', render: (row) => tons(row.total_tons) },
          { key: 'total_pcs', title: 'Штуки', render: (row) => Number(row.total_pcs || 0).toFixed(0) },
          { key: 'total_hours', title: 'Часы', render: (row) => Number(row.total_hours || 0).toFixed(1) },
          { key: 'total_earnings', title: 'Начислено', render: (row) => money(row.total_earnings) },
        ]}
        rows={rows}
      />
    </section>
  );
}

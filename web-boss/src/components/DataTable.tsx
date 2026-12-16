export function DataTable({
  columns,
  rows,
}: {
  columns: { key: string; title: string; render?: (row: Record<string, any>) => string }[];
  rows: Record<string, any>[];
}) {
  return (
    <table>
      <thead>
        <tr>{columns.map((column) => <th key={column.key}>{column.title}</th>)}</tr>
      </thead>
      <tbody>
        {rows.length === 0 && (
          <tr><td colSpan={columns.length}>Нет строк</td></tr>
        )}
        {rows.map((row, index) => (
          <tr key={row.id ?? index}>
            {columns.map((column) => (
              <td key={column.key}>{column.render ? column.render(row) : String(row[column.key] ?? '')}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

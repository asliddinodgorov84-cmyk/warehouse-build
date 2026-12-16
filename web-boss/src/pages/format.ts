export function dayKey(value: string) {
  return String(value || '').slice(0, 10);
}

export function localDay(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function sum(rows: Record<string, any>[], field: string) {
  return rows.reduce((total, row) => total + Number(row[field] || 0), 0);
}

export function lastDays(count: number) {
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const date = new Date();
    date.setDate(date.getDate() - i);
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    keys.push(`${date.getFullYear()}-${month}-${day}`);
  }
  return keys;
}

export function money(value: unknown) {
  return Number(value || 0).toLocaleString('ru-RU');
}

export function tons(value: unknown) {
  return Number(value || 0).toFixed(3);
}

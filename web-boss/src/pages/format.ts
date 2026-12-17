import type { Desk, Row } from '../api';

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
    keys.push(localDay(date));
  }
  return keys;
}

export function money(value: unknown) {
  return Math.round(Number(value || 0)).toLocaleString('ru-RU');
}

export function tons(value: unknown) {
  return Number(value || 0).toFixed(3);
}

/** Bags per ton for a product; cement bags are usually 50 kg → 20 per ton. */
export function bagsPerTon(product: Row | undefined) {
  const factor = Number(product?.conversion_factor || 0);
  return factor > 0 ? factor : 20;
}

export function bags(value: number) {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? rounded.toLocaleString('ru-RU') : rounded.toLocaleString('ru-RU', { maximumFractionDigits: 1 });
}

export function productIndex(desk: Desk) {
  return new Map(desk.products.map((row) => [Number(row.id), row]));
}

export function partyIndex(rows: Row[]) {
  return new Map(rows.map((row) => [Number(row.id), String(row.name || '')]));
}

export function dateTime(value: string | undefined) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 16).replace('T', ' ');
  return `${localDay(date)} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export function inDays(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(18, 0, 0, 0);
  return date;
}

/** Value for <input type="datetime-local"> in local time. */
export function localInput(date: Date) {
  return `${localDay(date)}T${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

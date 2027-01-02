import type { Desk, Row } from '../api';

/** Same choice as prefs.tsx. Read here so a list re-renders in the language already saved. */
function tajikUi() {
  return uiLang() === 'tg';
}

function uiLang() {
  try {
    return localStorage.getItem('wh_lang') || 'ru';
  } catch {
    return 'ru';
  }
}

const tgMonths = ['январ', 'феврал', 'март', 'апрел', 'май', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр'];
const uzMonths = ['январ', 'феврал', 'март', 'апрел', 'май', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр'];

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
  const n = Number(value || 0);
  if (!tajikUi()) return n.toFixed(3);
  return Number(n.toFixed(3)).toLocaleString('ru-RU', { maximumFractionDigits: 3 });
}

/** Hours on screen. Tajik uses a comma: «1,5». */
export function shownHours(value: unknown) {
  const text = Number(value || 0).toFixed(1);
  return tajikUi() ? text.replace('.', ',') : text;
}

/** A calendar day on screen. Tajik: «31 декабр». Logic still uses the ISO day. */
export function shownDay(value: unknown) {
  const raw = String(value || '').slice(0, 10);
  const lang = uiLang();
  if (lang !== 'tg' && lang !== 'uz') return raw || String(value || '');
  const date = new Date(`${raw}T12:00:00`);
  if (Number.isNaN(date.getTime())) return String(value || '');
  return `${date.getDate()} ${(lang === 'tg' ? tgMonths : uzMonths)[date.getMonth()]}`;
}

/** Warehouse brand on screen. A translated name wins; otherwise Tajik rewrites «Цемент» to «Сементи». */
export function shownBrand(name: unknown, row?: Record<string, unknown> | null) {
  const lang = uiLang();
  const translated = lang === 'tg' ? row?.name_tg : lang === 'uz' ? row?.name_uz : row?.name_ru;
  const text = String(translated || name || '');
  if (lang !== 'tg') return text;
  return text.replace(/\s*\([^)]*\)/g, '').replace(/(^|\s)[Цц]емент(?=\s|$)/g, '$1Сементи').trim() || text;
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
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  if (tajikUi()) return `${date.getDate()} ${tgMonths[date.getMonth()]}, соати ${date.getHours()}:${time.slice(3)}`;
  return `${localDay(date)} ${time}`;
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

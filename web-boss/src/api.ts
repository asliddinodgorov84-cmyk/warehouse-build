import { isScenarioRow, withoutScenario } from './scenarioFilter';
import { localDay } from './pages/format';

const API = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

export interface BossUser {
  id: number;
  username: string;
  full_name: string;
  role: string;
}

export interface Desk {
  stock: Row[];
  receipts: Row[];
  sales: Row[];
  overdue: Row[];
  soon: Row[];
  openDebts: Row[];
  loaders: Row[];
  productivity: Row[];
  buyers: Row[];
  products: Row[];
  bossSales: Row[];
  admins: Row[];
  saleNotices: string[];
  debtNotices: Row[];
}

export type Row = Record<string, any>;

export function loadSession(): { token: string; user: BossUser } | null {
  const raw = sessionStorage.getItem('boss_session');
  if (!raw) return null;
  try {
    return JSON.parse(raw) as { token: string; user: BossUser };
  } catch {
    return null;
  }
}

export function saveSession(token: string, user: BossUser) {
  sessionStorage.setItem('boss_session', JSON.stringify({ token, user }));
}

export function clearSession() {
  sessionStorage.removeItem('boss_session');
}

async function request(path: string, token: string | null, init?: RequestInit) {
  const headers = new Headers(init?.headers);
  headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(`${API}/api/v1${path}`, { ...init, headers });
  const text = await response.text();
  const body = text ? JSON.parse(text) : {};
  if (!response.ok) throw new Error(body.error || response.statusText);
  return body;
}

function list(payload: unknown): Row[] {
  if (Array.isArray(payload)) return payload;
  if (payload && typeof payload === 'object' && Array.isArray((payload as { data?: unknown }).data)) {
    return (payload as { data: Row[] }).data;
  }
  return [];
}

export async function login(username: string, password: string) {
  const body = await request('/auth/login', null, {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
  const payload = body.data ?? body;
  if (payload.user?.role !== 'manager' && payload.user?.role !== 'admin') {
    throw new Error('Этот вход только для руководителя');
  }
  return payload as { token: string; user: BossUser };
}

export async function deliverReport(token: string, text: string) {
  const body = await request('/reports', token, {
    method: 'POST',
    body: JSON.stringify({ text }),
  });
  const payload = body.data ?? body;
  const recipients = Array.isArray(payload.recipients) ? payload.recipients.map(String) : [];
  if (!recipients.length) throw new Error('report was not delivered');
  return recipients as string[];
}

export async function loadDesk(token: string): Promise<Desk> {
  const today = new Date();
  const from = localDay(new Date(today.getFullYear(), today.getMonth(), 1));
  const to = localDay(today);
  const debtsByStatus = (status: string) => request(`/debts?page=1&page_size=100&status=${status}`, token).catch(() => []);
  const [stock, receipts, sales, overdue, soon, loaders, productivity, buyersRaw, productsRaw, bossRaw, debtNoticesRaw, openRaw, partialRaw, lateRaw] = await Promise.all([
    request('/stock', token),
    request('/receipts?page=1&page_size=100', token),
    request('/sales?page=1&page_size=100', token),
    request('/debts/overdue?limit=100', token),
    request('/debts/due-soon?within_hours=168&limit=100', token),
    request('/loaders?active_only=true', token),
    request(`/productivity?from_date=${from}&to_date=${to}`, token).catch(() => []),
    request('/counterparties/buyers', token).catch(() => []),
    request('/products?page=1&page_size=100', token).catch(() => []),
    request('/sales/boss-view', token).catch(() => null),
    request('/debts/notices', token).catch(() => []),
    debtsByStatus('open'),
    debtsByStatus('partial'),
    debtsByStatus('overdue'),
  ]);
  const productRows = list(productsRaw);
  const buyerRows = list(buyersRaw);
  const hiddenProducts = new Set(productRows.filter(isScenarioRow).map((row) => Number(row.id)));
  const hiddenBuyers = new Set(buyerRows.filter(isScenarioRow).map((row) => Number(row.id)));
  const visible = (rows: Row[]) => withoutScenario(rows).filter((row) => {
    const productId = Number(row.product_id);
    const buyerId = Number(row.buyer_id);
    return !(hiddenProducts.has(productId) || hiddenBuyers.has(buyerId));
  });
  return {
    stock: withoutScenario(list(stock)),
    receipts: visible(list(receipts)),
    sales: visible(list(sales)),
    overdue: withoutScenario(list(overdue)),
    soon: withoutScenario(list(soon)),
    openDebts: withoutScenario([...list(openRaw), ...list(partialRaw), ...list(lateRaw)])
      .filter((row) => !hiddenBuyers.has(Number(row.buyer_id))),
    loaders: withoutScenario(list(loaders)),
    productivity: withoutScenario(list(productivity)),
    buyers: withoutScenario(buyerRows),
    products: withoutScenario(productRows),
    bossSales: withoutScenario(list((bossRaw as { data?: { sales?: unknown } } | null)?.data?.sales)),
    admins: list((bossRaw as { data?: { admins?: unknown } } | null)?.data?.admins),
    saleNotices: Array.isArray((bossRaw as { data?: { notices?: unknown } } | null)?.data?.notices)
      ? ((bossRaw as { data: { notices: string[] } }).data.notices)
      : [],
    debtNotices: withoutScenario(list(debtNoticesRaw)),
  };
}

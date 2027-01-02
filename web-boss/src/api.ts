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
  boss: boolean;
  stock: Row[];
  receipts: Row[];
  sales: Row[];
  overdue: Row[];
  soon: Row[];
  openDebts: Row[];
  loaders: Row[];
  productivity: Row[];
  buyers: Row[];
  suppliers: Row[];
  products: Row[];
  bossSales: Row[];
  admins: Row[];
  saleNotices: string[];
  debtNotices: Row[];
  alerts: Row[];
  notices: Row[];
  costs: Row[];
}

export type Row = Record<string, any>;

export function isBoss(user: BossUser | null | undefined) {
  return user?.role === 'manager';
}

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
  let body: any = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { error: text };
  }
  if (!response.ok) throw new Error(body.error || response.statusText);
  return body;
}

export async function send(token: string, method: string, path: string, payload?: unknown, reason?: string) {
  const headers: Record<string, string> = {};
  if (reason) headers['X-Change-Reason'] = encodeURIComponent(reason);
  const body = await request(path, token, {
    method,
    headers,
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  return body.data ?? body;
}

export function get(token: string, path: string) {
  return request(path, token).then((body) => body.data ?? body);
}

export type GeminiStatus = { ready: boolean; model: string; message_ru?: string; message_uz?: string };

export async function geminiStatus(token: string): Promise<GeminiStatus> {
  const data = await get(token, '/assistant/gemini') as GeminiStatus;
  return { ready: Boolean(data?.ready), model: String(data?.model || ''), message_ru: data?.message_ru, message_uz: data?.message_uz };
}

export function list(payload: unknown): Row[] {
  if (Array.isArray(payload)) return payload;
  if (payload && typeof payload === 'object' && Array.isArray((payload as { data?: unknown }).data)) {
    return (payload as { data: Row[] }).data;
  }
  return [];
}

export function docNumber(prefix: string) {
  const now = new Date();
  const stamp = `${localDay(now).replace(/-/g, '')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;
  return `${prefix}-${stamp}-${Math.floor(Math.random() * 900 + 100)}`;
}

export async function logout(token: string) {
  try {
    await request('/auth/logout', token, { method: 'POST' });
  } catch {
    /* The local session is cleared even if the server is unreachable. */
  }
}

export async function login(username: string, password: string) {
  const body = await request('/auth/login', null, {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
  const payload = body.data ?? body;
  if (payload.user?.role !== 'manager' && payload.user?.role !== 'admin') {
    throw new Error('login');
  }
  return payload as { token: string; user: BossUser };
}

/** Server speech: Uzbek (Sardor, Uzbek Latin), Tajik in Uzbek Latin (Madina, lang=tg). */
export async function speechAudio(token: string, text: string, lang?: 'tg') {
  const response = await fetch(`${API}/api/v1/tts?q=${encodeURIComponent(text)}${lang ? `&lang=${lang}` : ''}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok || !String(response.headers.get('content-type') || '').startsWith('audio/')) {
    throw new Error('tts');
  }
  return response.blob();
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

export async function findOrCreateParty(token: string, rows: Row[], name: string, phone: string, kind: 'buyer' | 'supplier') {
  const clean = name.trim();
  const found = rows.find((row) => String(row.name || '').trim().toLowerCase() === clean.toLowerCase());
  if (found) return Number(found.id);
  const created = await send(token, 'POST', '/counterparties', {
    name: clean,
    phone: phone.trim(),
    is_buyer: kind === 'buyer',
    is_supplier: kind === 'supplier',
  });
  return Number(created.id);
}

export type SaleDraft = {
  buyerId: number;
  productId: number;
  qtyTon: number;
  priceTon: number;
  credit: boolean;
  dueAt?: string;
  notes?: string;
  date?: string;
  loaderName?: string;
  loaderBags?: number;
};

export function createSale(token: string, draft: SaleDraft) {
  return send(token, 'POST', '/sales', {
    doc_number: docNumber('S'),
    doc_date: draft.date || localDay(),
    buyer_id: draft.buyerId,
    product_id: draft.productId,
    qty_ton: draft.qtyTon,
    unit_price_ton: draft.priceTon,
    notes: draft.notes || '',
    create_debt: draft.credit,
    debt_due_at: draft.credit ? draft.dueAt : undefined,
    loader_name: draft.loaderName || '',
    loader_bags: draft.loaderBags,
  });
}

export type ReceiptDraft = {
  supplierId: number;
  productId: number;
  qtyTon: number;
  priceTon?: number;
  salePriceBag?: number;
  notes?: string;
  date?: string;
};

export function createReceipt(token: string, draft: ReceiptDraft) {
  return send(token, 'POST', '/receipts', {
    doc_number: docNumber('R'),
    doc_date: draft.date || localDay(),
    supplier_id: draft.supplierId,
    product_id: draft.productId,
    qty_ton: draft.qtyTon,
    unit_price_ton: draft.priceTon && draft.priceTon > 0 ? draft.priceTon : undefined,
    sale_price_bag: draft.salePriceBag,
    notes: draft.notes || '',
  });
}

export async function loadDesk(token: string, boss: boolean): Promise<Desk> {
  const today = new Date();
  const from = localDay(new Date(today.getFullYear(), today.getMonth(), 1));
  const to = localDay(today);
  const none = Promise.resolve([] as unknown);
  const debtsByStatus = (status: string) => (boss ? request(`/debts?page=1&page_size=100&status=${status}`, token).catch(() => []) : none);
  const bossOnly = (path: string) => (boss ? request(path, token).catch(() => []) : none);
  const [stock, receipts, sales, overdue, soon, loaders, productivity, buyersRaw, suppliersRaw, productsRaw, bossRaw, debtNoticesRaw, openRaw, partialRaw, lateRaw, alertsRaw, noticesRaw, costsRaw] = await Promise.all([
    request('/stock', token),
    request('/receipts?page=1&page_size=200', token).catch(() => []),
    request('/sales?page=1&page_size=200', token),
    bossOnly('/debts/overdue?limit=100'),
    bossOnly('/debts/due-soon?within_hours=168&limit=100'),
    request('/loaders?active_only=true', token).catch(() => []),
    bossOnly(`/productivity?from_date=${from}&to_date=${to}`),
    request('/counterparties/buyers', token).catch(() => []),
    request('/counterparties/suppliers', token).catch(() => []),
    request('/products?page=1&page_size=100', token).catch(() => []),
    boss ? request('/sales/boss-view', token).catch(() => null) : Promise.resolve(null),
    bossOnly('/debts/notices'),
    debtsByStatus('open'),
    debtsByStatus('partial'),
    debtsByStatus('overdue'),
    bossOnly('/alerts'),
    bossOnly('/notices'),
    bossOnly('/ledger/costs'),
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
  const boss_ = bossRaw as { data?: { sales?: unknown; admins?: unknown; notices?: unknown } } | null;
  return {
    boss,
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
    suppliers: withoutScenario(list(suppliersRaw)),
    products: withoutScenario(productRows),
    bossSales: withoutScenario(list(boss_?.data?.sales)),
    admins: list(boss_?.data?.admins),
    saleNotices: Array.isArray(boss_?.data?.notices) ? (boss_!.data!.notices as string[]) : [],
    debtNotices: withoutScenario(list(debtNoticesRaw)),
    alerts: list(alertsRaw).filter((row) => !hiddenProducts.has(Number(row.product_id))),
    notices: list(noticesRaw),
    costs: list(costsRaw),
  };
}

export type AppSettings = { daily_report_time: string; daily_report_tz: string; loader_rate_per_bag: string };

export async function loadSettings(token: string): Promise<AppSettings> {
  const data = await get(token, '/settings') as AppSettings;
  return {
    daily_report_time: data.daily_report_time || '20:00',
    daily_report_tz: data.daily_report_tz || 'Asia/Dushanbe',
    loader_rate_per_bag: data.loader_rate_per_bag || '',
  };
}

export function saveSettings(token: string, dailyReportTime: string, loaderRate = '') {
  return send(token, 'PUT', '/settings', { daily_report_time: dailyReportTime, loader_rate_per_bag: loaderRate }, 'ставка или время отчёта');
}

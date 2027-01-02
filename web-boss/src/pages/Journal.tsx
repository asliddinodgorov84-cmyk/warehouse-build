import { PageProps, useRemote } from '../components/ui';
import { usePrefs } from '../prefs';
import { dateTime } from './format';
import type { Key } from '../i18n';

function label(value: unknown, t: (key: Key) => string) {
  const key = String(value || '');
  const map: Record<string, Key> = {
    create: 'journalCreate',
    cancel: 'journalCancel',
    update: 'journalUpdate',
    deleted: 'journalDelete',
    hidden: 'journalHide',
    sale: 'navSales',
    receipt: 'navReceipts',
    brand: 'brandCol',
    settings: 'settingsTitle',
    inventory: 'navInventory',
    inventory_count: 'navInventory',
    write_off: 'navWriteoffs',
    writeoff: 'navWriteoffs',
    staff: 'roleSeller',
    debt: 'navDebts',
    debt_due: 'navDebts',
    price: 'pricePerBag',
  };
  return map[key] ? t(map[key]) : key;
}

export function Journal({ token }: PageProps) {
  const { t } = usePrefs();
  const [rows] = useRemote<Record<string, any>[]>(token, '/ledger/audit-logs?limit=100', []);
  const list = Array.isArray(rows) ? rows : [];
  return (
    <div className="page">
      <div className="page-head"><h1>{t('navJournal')}</h1></div>
      <ul className="list">
        {list.map((row) => (
          <li key={row.id}>
            <div>
              <b>{label(row.action, t)} · {label(row.entity, t)} {row.entity_id || ''}</b>
              <span className="sub">{dateTime(row.created_at)} · {t('journalWho')}: {row.user_role === 'manager' ? t('roleBoss') : row.user_role === 'admin' ? t('roleSeller') : (row.user_role || '—')}</span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

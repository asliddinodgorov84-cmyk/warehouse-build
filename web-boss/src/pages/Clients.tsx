import { useState } from 'react';
import { Row } from '../api';
import { Empty, PageProps, useRemote } from '../components/ui';
import { usePrefs } from '../prefs';
import { withoutScenario } from '../scenarioFilter';
import { bags, dateTime, money, shownBrand, shownDay, tons } from './format';
import { downloadCsv, downloadExcel } from '../exportTable';

function ClientCard({ token, id, onBack }: { token: string; id: number; onBack: () => void }) {
  const { t } = usePrefs();
  const [card, loading] = useRemote<Row | null>(token, `/ledger/clients/${id}`, null);
  if (loading && !card) return <p className="muted">{t('loading')}</p>;
  if (!card) return <Empty text={t('noHistory')} />;
  const sales = (card.sales as Row[]).filter((row) => row.status !== 'cancelled');
  const debts = card.debts as Row[];
  const payments = card.payments as Row[];
  const owed = debts.filter((row) => ['open', 'partial', 'overdue'].includes(String(row.status))).reduce((sum, row) => sum + Number(row.remain_money || 0), 0);
  const bought = sales.reduce((sum, row) => sum + Number(row.total_amount || 0), 0);
  const boughtBags = sales.reduce((sum, row) => sum + Number(row.qty_ton || 0) * Number(row.conversion_factor || 20), 0);

  return (
    <div className="page">
      <div className="panel-head">
        <div className="page-head">
          <p className="kicker">{t('clientCard')}</p>
          <h1>{card.client.name}</h1>
          <p className="muted">{[card.client.phone, card.client.address].filter(Boolean).join(' · ')}</p>
        </div>
        <button type="button" className="btn ghost" onClick={onBack}>{t('back')}</button>
      </div>
      <section className="cards">
        <article className="card"><span>{t('totalBought')}</span><strong>{money(bought)} {t('sum')}</strong><span>{bags(boughtBags)} {t('bags')} · {sales.length}</span></article>
        <article className="card" style={{ animationDelay: '100ms' }}><span>{t('totalDebt')}</span><strong>{money(owed)} {t('sum')}</strong><span>{debts.filter((row) => row.is_overdue).length ? t('overdue') : '\u00a0'}</span></article>
      </section>
      <div className="grid-2">
        <section className="panel">
          <h2>{t('purchases')}</h2>
          {sales.length === 0 && <Empty text={t('noHistory')} />}
          <ul className="list">
            {sales.map((row) => (
              <li key={row.id}>
                <div>
                  <b>{shownBrand(row.product_name, row)}</b>
                  <span className="sub">{shownDay(row.doc_date)} · {bags(Number(row.qty_ton) * Number(row.conversion_factor || 20))} {t('bags')} · {tons(row.qty_ton)} {t('tons')}</span>
                </div>
                <div className="end">
                  <b>{money(row.total_amount)}</b>
                  <span className="sub">{row.debt_id ? t('credit') : t('paid')}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
        <div className="page" style={{ gap: 16 }}>
          <section className="panel">
            <h2>{t('debtsHistory')}</h2>
            {debts.length === 0 && <Empty text={t('noHistory')} />}
            <ul className="list">
              {debts.map((row) => (
                <li key={row.id}>
                  <div>
                    <b>{money(row.amount_money)} {t('sum')}</b>
                    <span className="sub">{dateTime(row.created_at)} → {t('due')}: {dateTime(row.due_at)}</span>
                  </div>
                  <div className="end" style={{ display: 'grid', gap: 4, justifyItems: 'end' }}>
                    <b>{money(row.remain_money)}</b>
                    <span className={row.is_overdue ? 'pill strong' : 'pill'}>{row.status === 'closed' ? t('paid') : row.is_overdue ? t('overdue') : t('debtLeft')}</span>
                  </div>
                </li>
              ))}
            </ul>
          </section>
          <section className="panel">
            <h2>{t('payments')}</h2>
            {payments.length === 0 && <Empty text={t('noHistory')} />}
            <ul className="list">
              {payments.map((row) => (
                <li key={row.id}>
                  <span>{dateTime(row.payment_date)}</span>
                  <b className="end">{money(row.amount_money)} {t('sum')}</b>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}

export function Clients({ token }: PageProps) {
  const { t, lang } = usePrefs();
  const [raw, loading] = useRemote<Row[]>(token, '/ledger/clients', []);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  if (open != null) return <ClientCard token={token} id={open} onBack={() => setOpen(null)} />;
  const clients = withoutScenario(raw).filter((row) => {
    const q = query.trim().toLowerCase();
    return !q || String(row.name).toLowerCase().includes(q) || String(row.phone).includes(q);
  });
  return (
    <div className="page">
      <div className="panel-head">
        <div className="page-head"><h1>{t('clientsTitle')}</h1></div>
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('search')} aria-label={t('search')} style={{ maxWidth: 280 }} />
        <div className="export-actions">
          <button type="button" className="btn soft sm" onClick={() => downloadCsv('klienty.csv', [t('buyer'), t('phone'), t('totalBought'), t('totalDebt')], clients.map((row) => [row.name, row.phone, row.bought_money, row.debt_remain]))}>{t('exportCsv')}</button>
          <button type="button" className="btn soft sm" onClick={() => downloadExcel('klienty.xls', [t('buyer'), t('phone'), t('totalBought'), t('totalDebt')], clients.map((row) => [row.name, row.phone, row.bought_money, row.debt_remain]))}>{t('exportExcel')}</button>
        </div>
      </div>
      <section className="panel">
        {!loading && clients.length === 0 && <Empty text={t('noClients')} />}
        <ul className="list">
          {clients.map((row) => (
            <li key={row.id} className="click" onClick={() => setOpen(Number(row.id))} role="button" tabIndex={0}
              onKeyDown={(event) => event.key === 'Enter' && setOpen(Number(row.id))}>
              <div>
                <b>{row.name}</b>
                <span className="sub">{[row.phone, row.last_date ? shownDay(row.last_date) : ''].filter(Boolean).join(' · ')}</span>
              </div>
              <div className="end">
                <b>{money(row.bought_money)} {t('sum')}</b>
                <span className="sub">{Number(row.debt_remain) > 0 ? `${t('totalDebt')}: ${money(row.debt_remain)}${lang === 'tg' ? ` ${t('sum')}` : ''}` : '\u00a0'}</span>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

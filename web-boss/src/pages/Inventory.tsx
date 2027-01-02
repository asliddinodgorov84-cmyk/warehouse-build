import { useState } from 'react';
import { Row, send } from '../api';
import { Empty, errorText, PageProps, useRemote } from '../components/ui';
import { usePrefs } from '../prefs';
import { withoutScenario } from '../scenarioFilter';
import { bags, bagsPerTon, productIndex, shownBrand, shownDay } from './format';

function signed(value: number) {
  const text = bags(Math.abs(value));
  if (Math.abs(value) < 0.05) return '0';
  return value > 0 ? `+${text}` : `−${text}`;
}

export function Inventory({ desk, token, onChanged, toast }: PageProps) {
  const { t } = usePrefs();
  const [list, , reload] = useRemote<Row[]>(token, '/ledger/inventory?limit=40', []);
  const [counts, setCounts] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState('');
  const products = productIndex(desk);
  const rows = desk.stock.map((row) => {
    const perTon = bagsPerTon(products.get(Number(row.product_id)) ?? row);
    return { id: Number(row.product_id), name: String(row.name), perTon, bookBags: Number(row.stock_ton || 0) * perTon };
  });

  async function save(id: number, perTon: number, apply: boolean) {
    const typed = counts[id];
    if (typed === undefined || typed === '' || Number(typed) < 0) {
      setError(t('required'));
      return;
    }
    setBusy(id);
    setError('');
    try {
      const actualTon = Math.round((Number(typed) / perTon) * 1000) / 1000;
      await send(token, 'POST', '/ledger/inventory', { product_id: id, actual_ton: actualTon, apply });
      setCounts((all) => ({ ...all, [id]: '' }));
      toast(apply ? t('applied') : t('saved'));
      await Promise.all([onChanged(), reload()]);
    } catch (err) {
      setError(errorText(err, t('error')));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1>{t('inventoryTitle')}</h1>
        <p className="muted">{t('inventoryHint')}</p>
      </div>
      {error && <p className="err">{error}</p>}
      <section className="panel">
        {rows.length === 0 && <Empty text={t('noBrands')} />}
        {rows.length > 0 && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t('brandCol')}</th>
                  <th className="num">{t('bookQty')}</th>
                  <th className="num">{t('actualQty')}</th>
                  <th className="num">{t('diff')}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const typed = counts[row.id] ?? '';
                  const diff = typed === '' ? null : Number(typed) - row.bookBags;
                  return (
                    <tr key={row.id}>
                      <td>{shownBrand(row.name, row)}</td>
                      <td className="num">{bags(row.bookBags)} {t('bags')}</td>
                      <td className="num">
                        <input type="number" min="0" step="1" value={typed} aria-label={`${t('actualQty')}: ${row.name}`}
                          onChange={(event) => setCounts((all) => ({ ...all, [row.id]: event.target.value }))}
                          style={{ width: 120, minHeight: 40, textAlign: 'right' }} />
                      </td>
                      <td className="num"><b>{diff == null ? '—' : `${signed(diff)} ${t('bags')}`}</b></td>
                      <td className="num">
                        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                          <button type="button" className="btn soft sm" disabled={busy === row.id || typed === ''} onClick={() => save(row.id, row.perTon, false)}>{t('checkDiff')}</button>
                          <button type="button" className="btn sm" disabled={busy === row.id || typed === '' || diff === 0} onClick={() => save(row.id, row.perTon, true)}>{t('applyDiff')}</button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel">
        <h2>{t('inventoryList')}</h2>
        {withoutScenario(list).length === 0 && <Empty text={t('noInventory')} />}
        <ul className="list">
          {withoutScenario(list).map((row) => {
            const perTon = Number(row.conversion_factor || 20);
            const diff = Number(row.diff_ton) * perTon;
            return (
              <li key={row.id}>
                <div>
                  <b>{shownBrand(row.product_name, row)}</b>
                  <span className="sub">{shownDay(row.count_date)} · {t('bookQty')}: {bags(Number(row.book_ton) * perTon)} · {t('actualQty')}: {bags(Number(row.actual_ton) * perTon)}</span>
                </div>
                <div className="end">
                  <b>{Math.abs(diff) < 0.05 ? t('noDiff') : `${signed(diff)} ${t('bags')}`}</b>
                  {row.applied && <span className="sub">{t('applied')}</span>}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

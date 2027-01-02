import { FormEvent, useState } from 'react';
import { send } from '../api';
import { Empty, Field, PageProps, Sheet } from '../components/ui';
import { usePrefs } from '../prefs';
import { shownError } from '../tajik';
import { bags, bagsPerTon, money, productIndex, shownBrand, tons } from './format';

export function Stock({ desk, token, boss, onChanged, toast }: PageProps) {
  const { t } = usePrefs();
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const products = productIndex(desk);
  const costs = new Map(desk.costs.map((row) => [Number(row.product_id), Number(row.avg_cost_ton || 0)]));
  const rows = desk.stock
    .map((row) => {
      const product = products.get(Number(row.product_id));
      const perTon = bagsPerTon(product ?? row);
      const stockTon = Number(row.stock_ton || 0);
      const minTon = Number(row.min_stock_ton || 0);
      return {
        id: Number(row.product_id),
        name: String(row.name || product?.name || '—'),
        row,
        perTon,
        stockTon,
        stockBags: stockTon * perTon,
        minBags: minTon * perTon,
        low: minTon > 0 ? stockTon < minTon : stockTon <= 0,
        costBag: costs.get(Number(row.product_id)) ? (costs.get(Number(row.product_id)) as number) / perTon : 0,
      };
    })
    .sort((a, b) => Number(b.low) - Number(a.low) || b.stockBags - a.stockBags);
  const totalBags = rows.reduce((total, row) => total + Math.max(row.stockBags, 0), 0);
  const totalTons = rows.reduce((total, row) => total + Math.max(row.stockTon, 0), 0);
  const stockValue = rows.reduce((total, row) => total + Math.max(row.stockBags, 0) * row.costBag, 0);

  async function addBrand(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name') || '').trim();
    const bagKg = Number(form.get('bag_kg') || 0);
    const minBags = Number(form.get('min_bags') || 0);
    if (!name || bagKg <= 0) {
      setError(t('required'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      await send(token, 'POST', '/ledger/brands', { name, bag_kg: bagKg, min_bags: minBags });
      setAdding(false);
      toast(t('saved'));
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? shownError(err.message) : t('error'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <div className="panel-head">
        <div className="page-head">
          <h1>{t('navStock')}</h1>
          <p className="muted">
            {bags(totalBags)} {t('bags')} · {tons(totalTons)} {t('tons')}
            {boss && stockValue > 0 && <> · {t('stockValue')}: {money(stockValue)} {t('sum')}</>}
          </p>
        </div>
        {boss && <button type="button" className="btn light" onClick={() => setAdding(true)}>{t('addBrand')}</button>}
      </div>

      {rows.length === 0 && <section className="panel"><Empty text={t('noBrands')} /></section>}
      {rows.length > 0 && (
        <section className="panel">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t('brandCol')}</th>
                  <th className="num">{t('qty')}</th>
                  <th>{t('unit')}</th>
                  {boss && <th className="num">{t('priceBuyBag')}</th>}
                  <th>{t('status')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className={row.low ? 'low' : undefined}>
                    <td data-label={t('brandCol')}>
                      <b>{shownBrand(row.name, row.row)}</b>
                      <span className="sub">{tons(row.stockTon)} {t('tons')} · {t('minimum')}: {bags(row.minBags)} {t('bags')}</span>
                    </td>
                    <td data-label={t('qty')} className={row.low ? 'num warn' : 'num'}>{bags(row.stockBags)}</td>
                    <td data-label={t('unit')}>{t('bags')}</td>
                    {boss && <td data-label={t('priceBuyBag')} className="num price">{row.costBag > 0 ? `${money(row.costBag)} ${t('sum')}` : '—'}</td>}
                    <td data-label={t('status')}><span className={row.low ? 'pill warn' : 'pill'}>{row.low ? t('low') : t('ok')}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {adding && (
        <Sheet title={t('addBrand')} onClose={() => setAdding(false)}>
          <form className="form" onSubmit={addBrand}>
            <Field label={t('brandName')}><input name="name" autoFocus required /></Field>
            <div className="form-row">
              <Field label={t('bagWeight')}><input name="bag_kg" type="number" min="1" step="0.5" defaultValue={50} required /></Field>
              <Field label={t('minBags')}><input name="min_bags" type="number" min="0" step="1" defaultValue={100} /></Field>
            </div>
            {error && <p className="err">{error}</p>}
            <button className="btn wide" disabled={busy}>{busy ? <i className="btn-spin" /> : t('save')}</button>
          </form>
        </Sheet>
      )}
    </div>
  );
}

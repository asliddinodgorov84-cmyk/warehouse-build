import { FormEvent, useState } from 'react';
import { docNumber, findOrCreateParty, Row, send } from '../api';
import { Empty, errorText, Field, PageProps, useRemote } from '../components/ui';
import { usePrefs } from '../prefs';
import { withoutScenario } from '../scenarioFilter';
import { bags, bagsPerTon, localDay, money, productIndex, shownBrand, shownDay } from './format';
import { BrandSelect } from './shared';

type Line = { productId: string; qty: string; buy: string; sale: string };

const emptyLine = (): Line => ({ productId: '', qty: '', buy: '', sale: '' });

export function Receipts({ desk, token, boss, onChanged, toast }: PageProps) {
  const { t } = usePrefs();
  const path = boss ? '/ledger/receipts?limit=80' : '/receipts?page=1&page_size=80';
  const [list, , reload] = useRemote<Row[]>(token, path, []);
  const [supplier, setSupplier] = useState('');
  const [date, setDate] = useState(localDay());
  const [lines, setLines] = useState<Line[]>([emptyLine()]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const products = productIndex(desk);

  function patch(index: number, next: Partial<Line>) {
    setLines((rows) => rows.map((row, i) => (i === index ? { ...row, ...next } : row)));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const prepared = [];
    for (const line of lines) {
      const product = products.get(Number(line.productId));
      const qty = Number(line.qty);
      const buy = Number(line.buy);
      const sale = Number(line.sale);
      if (!product || qty <= 0) {
        setError(t('required'));
        return;
      }
      if (!(buy > 0)) {
        setError(t('buyPriceRequired'));
        return;
      }
      if (!(sale > 0)) {
        setError(t('salePriceRequired'));
        return;
      }
      if (qty > 100000 || buy > 10000000 || sale > 10000000) {
        setError(t('required'));
        return;
      }
      const perTon = bagsPerTon(product);
      prepared.push({
        doc_number: docNumber('R'),
        doc_date: date,
        product_id: Number(line.productId),
        qty_ton: qty / perTon,
        unit_price_ton: Math.round(buy * perTon * 100) / 100,
        sale_price_bag: sale,
      });
    }
    const cheap = lines.some((line) => Number(line.sale) < Number(line.buy));
    if (cheap && !window.confirm(t('belowCost'))) return;
    setBusy(true);
    setError('');
    try {
      let supplierId = 0;
      if (supplier.trim()) supplierId = await findOrCreateParty(token, desk.suppliers, supplier, '', 'supplier');
      await send(token, 'POST', '/receipts/batch', { doc_date: date, supplier_id: supplierId, lines: prepared });
      setLines([emptyLine()]);
      toast(t('saved'));
      await Promise.all([onChanged(), reload()]);
    } catch (err) {
      setError(errorText(err, t('error')));
    } finally {
      setBusy(false);
    }
  }

  async function cancelRow(row: Row) {
    if (!window.confirm(t('cancelConfirm'))) return;
    try {
      if (boss) await send(token, 'POST', `/receipts/${row.id}/cancel`, {}, t('cancelReceipt'));
      else {
        await send(token, 'POST', '/cancel-requests', { kind: 'receipt', id: Number(row.id) });
        toast(t('cancelAsked'));
        return;
      }
      toast(t('cancelled'));
      await Promise.all([onChanged(), reload()]);
    } catch (err) {
      setError(errorText(err, t('error')));
    }
  }

  const rows = withoutScenario(Array.isArray(list) ? list : []);

  return (
    <div className="page">
      <div className="page-head"><h1>{t('navReceipts')}</h1></div>
      <div className="grid-form">
        <section className="panel">
          <h2>{t('newReceipt')}</h2>
          <form className="form" onSubmit={submit} noValidate>
            <Field label={t('supplier')}>
              <input list="supplier-list" value={supplier} onChange={(event) => setSupplier(event.target.value)} placeholder={t('pickSupplier')} />
              <datalist id="supplier-list">
                {desk.suppliers.map((row) => <option key={row.id} value={row.name} />)}
              </datalist>
            </Field>
            <Field label={t('date')}>
              <input type="date" value={date} onChange={(event) => setDate(event.target.value)} required />
            </Field>
            {lines.map((line, index) => {
              const product = products.get(Number(line.productId));
              const warn = Number(line.sale) > 0 && Number(line.buy) > 0 && Number(line.sale) < Number(line.buy);
              return (
                <div className="receipt-line" key={index}>
                  <BrandSelect products={desk.products} stock={desk.stock} value={line.productId} onChange={(value) => {
                    const chosen = products.get(Number(value));
                    patch(index, { productId: value, sale: line.sale || (chosen?.sale_price_bag ? String(Math.round(Number(chosen.sale_price_bag))) : '') });
                  }} />
                  <Field label={t('qty')}>
                    <input type="number" min="1" max="100000" step="1" value={line.qty} onChange={(event) => patch(index, { qty: event.target.value })} required />
                  </Field>
                  <div className="form-row">
                    <Field label={t('priceBuyBag')}>
                      <input type="number" min="1" step="100" value={line.buy} onChange={(event) => patch(index, { buy: event.target.value })} required />
                    </Field>
                    <Field label={t('salePriceBag')}>
                      <input type="number" min="1" step="100" value={line.sale} onChange={(event) => patch(index, { sale: event.target.value })} required />
                    </Field>
                  </div>
                  {product && line.qty && <p className="muted">{bags(Number(line.qty))} {t('bags')}</p>}
                  {warn && <p className="err">{t('belowCost')}</p>}
                  {lines.length > 1 && <button type="button" className="btn ghost sm" onClick={() => setLines((rows) => rows.filter((_, i) => i !== index))}>{t('removeLine')}</button>}
                </div>
              );
            })}
            <button type="button" className="btn soft" onClick={() => setLines((rows) => [...rows, emptyLine()])}>{t('addBrandLine')}</button>
            {error && <p className="err">{error}</p>}
            <div className="form-foot">
              <button className="btn" disabled={busy}>{busy ? <i className="btn-spin" /> : t('save')}</button>
            </div>
          </form>
        </section>

        <section className="panel">
          <h2>{t('receiptsList')}</h2>
          {rows.length === 0 && <Empty text={t('noReceipts')} />}
          <ul className="list">
            {rows.map((row) => {
              const perTonRow = bagsPerTon(products.get(Number(row.product_id)));
              const cancelled = row.status === 'cancelled';
              return (
                <li key={row.id}>
                  <div>
                    <b>{shownBrand(row.product_name || products.get(Number(row.product_id))?.name, row)}</b>
                    <span className="sub">{shownDay(row.doc_date)} · {row.supplier_name || '—'}</span>
                  </div>
                  <div className="end">
                    <b>{bags(Number(row.qty_pcs || Number(row.qty_ton) * perTonRow))} {t('bags')}</b>
                    {boss && Number(row.unit_price_ton) > 0 && <span className="sub">{money(Number(row.unit_price_ton) / perTonRow)}/{t('bags')}</span>}
                  </div>
                  {cancelled ? <span className="pill">{t('cancelled')}</span> : (
                    <button type="button" className="btn ghost sm" onClick={() => cancelRow(row)}>{boss ? t('cancelReceipt') : t('askCancel')}</button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}

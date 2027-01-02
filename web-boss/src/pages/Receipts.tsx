import { FormEvent, useState } from 'react';
import { docNumber, findOrCreateParty, Row, send } from '../api';
import { Empty, errorText, Field, PageProps, useRemote } from '../components/ui';
import { usePrefs } from '../prefs';
import { withoutScenario } from '../scenarioFilter';
import { bags, bagsPerTon, localDay, money, productIndex, shownBrand, shownDay, tons } from './format';
import { BrandSelect, QtyField, toTons, Unit } from './shared';

export function Receipts({ desk, token, onChanged, toast }: PageProps) {
  const { t } = usePrefs();
  const [list, , reload] = useRemote<Row[]>(token, '/ledger/receipts?limit=50', []);
  const [productId, setProductId] = useState('');
  const [supplier, setSupplier] = useState('');
  const [phone, setPhone] = useState('');
  const [unit, setUnit] = useState<Unit>('bags');
  const [qty, setQty] = useState('');
  const [priceBag, setPriceBag] = useState('');
  const [date, setDate] = useState(localDay());
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const products = productIndex(desk);
  const product = products.get(Number(productId));
  const qtyTon = toTons(unit, qty, product);
  const perTon = bagsPerTon(product);
  const priceTon = Number(priceBag || 0) * perTon;
  const known = desk.suppliers.some((row) => String(row.name).toLowerCase() === supplier.trim().toLowerCase());

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!product || !supplier.trim() || qtyTon <= 0) {
      setError(t('required'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const supplierId = await findOrCreateParty(token, desk.suppliers, supplier, phone, 'supplier');
      await send(token, 'POST', '/receipts', {
        doc_number: docNumber('R'),
        doc_date: date,
        supplier_id: supplierId,
        product_id: Number(productId),
        qty_ton: qtyTon,
        unit_price_ton: priceTon > 0 ? Math.round(priceTon * 100) / 100 : undefined,
        notes,
      });
      setQty('');
      setNotes('');
      toast(t('saved'));
      await Promise.all([onChanged(), reload()]);
    } catch (err) {
      setError(errorText(err, t('error')));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <div className="page-head"><h1>{t('navReceipts')}</h1></div>
      <div className="grid-form">
        <section className="panel">
          <h2>{t('newReceipt')}</h2>
          <form className="form" onSubmit={submit}>
            <BrandSelect products={desk.products} stock={desk.stock} value={productId} onChange={setProductId} />
            <Field label={t('supplier')}>
              <input list="supplier-list" value={supplier} onChange={(event) => setSupplier(event.target.value)} placeholder={t('pickSupplier')} required />
              <datalist id="supplier-list">
                {desk.suppliers.map((row) => <option key={row.id} value={row.name} />)}
              </datalist>
            </Field>
            {supplier.trim() && !known && (
              <Field label={`${t('supplierNew')} · ${t('phone')}`}>
                <input value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="+998" />
              </Field>
            )}
            <QtyField unit={unit} setUnit={setUnit} value={qty} setValue={setQty} product={product} />
            <div className="form-row">
              <Field label={t('priceBuyBag')}>
                <input type="number" min="0" step="100" value={priceBag} onChange={(event) => setPriceBag(event.target.value)} />
              </Field>
              <Field label={t('date')}>
                <input type="date" value={date} onChange={(event) => setDate(event.target.value)} required />
              </Field>
            </div>
            <Field label={t('notes')}><input value={notes} onChange={(event) => setNotes(event.target.value)} /></Field>
            {error && <p className="err">{error}</p>}
            <div className="form-foot">
              <strong>{money(qtyTon * priceTon)} {t('sum')}</strong>
              <button className="btn" disabled={busy}>{busy ? <i className="btn-spin" /> : t('save')}</button>
            </div>
          </form>
        </section>

        <section className="panel">
          <h2>{t('receiptsList')}</h2>
          {withoutScenario(list).length === 0 && <Empty text={t('noReceipts')} />}
          <ul className="list">
            {withoutScenario(list).map((row) => {
              const perTonRow = bagsPerTon(products.get(Number(row.product_id)));
              const priceRowBag = Number(row.unit_price_ton || 0) / perTonRow;
              return (
                <li key={row.id}>
                  <div>
                    <b>{shownBrand(row.product_name, row)}</b>
                    <span className="sub">{shownDay(row.doc_date)} · {row.supplier_name}</span>
                  </div>
                  <div className="end">
                    <b>{bags(Number(row.qty_ton) * perTonRow)} {t('bags')}</b>
                    <span className="sub">{tons(row.qty_ton)} {t('tons')}{priceRowBag > 0 && <> · {money(priceRowBag)}/{t('bags')} · {money(row.total_amount)} {t('sum')}</>}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}

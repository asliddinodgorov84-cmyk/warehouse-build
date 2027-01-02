import { FormEvent, useEffect, useState } from 'react';
import { createSale, findOrCreateParty } from '../api';
import { Empty, errorText, Field, PageProps, Seg } from '../components/ui';
import { usePrefs } from '../prefs';
import { bags, bagsPerTon, inDays, localDay, localInput, money, partyIndex, productIndex, shownBrand, shownDay, tons } from './format';
import { BrandSelect, QtyField, toTons, Unit } from './shared';
import { Receipt } from '../components/Receipt';

export function lastPriceTon(sales: Record<string, any>[], productId: number) {
  const row = sales.find((sale) => Number(sale.product_id) === productId && sale.status !== 'cancelled');
  return row ? Number(row.unit_price_ton || 0) : 0;
}

export function Sales({ desk, token, onChanged, toast }: PageProps) {
  const { t } = usePrefs();
  const [productId, setProductId] = useState('');
  const [buyer, setBuyer] = useState('');
  const [phone, setPhone] = useState('');
  const [unit, setUnit] = useState<Unit>('bags');
  const [qty, setQty] = useState('');
  const [priceBag, setPriceBag] = useState('');
  const [pay, setPay] = useState<'paid' | 'credit'>('paid');
  const [due, setDue] = useState(localInput(inDays(7)));
  const [date, setDate] = useState(localDay());
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<{ buyer: string; product: string; qty: string; total: string; doc: string } | null>(null);
  const products = productIndex(desk);
  const buyers = partyIndex(desk.buyers);
  const product = products.get(Number(productId));
  const perTon = bagsPerTon(product);
  const qtyTon = toTons(unit, qty, product);
  const priceTon = Number(priceBag || 0) * perTon;
  const stockTon = Number(desk.stock.find((row) => Number(row.product_id) === Number(productId))?.stock_ton || 0);
  const known = desk.buyers.some((row) => String(row.name).toLowerCase() === buyer.trim().toLowerCase());
  const short = Boolean(product) && qtyTon > stockTon + 1e-9;

  useEffect(() => {
    if (!productId) return;
    const chosen = products.get(Number(productId));
    const last = lastPriceTon(desk.sales, Number(productId));
    if (last > 0) setPriceBag(String(Math.round(last / bagsPerTon(chosen))));
    else if (Number(chosen?.sale_price_bag) > 0) setPriceBag(String(Math.round(Number(chosen?.sale_price_bag))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!product || !buyer.trim() || qtyTon <= 0 || priceTon <= 0) {
      setError(t('required'));
      return;
    }
    if (short) {
      setError(`${t('notEnough')}: ${bags(stockTon * perTon)} ${t('bags')}`);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const buyerId = await findOrCreateParty(token, desk.buyers, buyer, phone, 'buyer');
      const sale = await createSale(token, {
        buyerId,
        productId: Number(productId),
        qtyTon,
        priceTon: Math.round(priceTon * 100) / 100,
        credit: pay === 'credit',
        dueAt: pay === 'credit' ? new Date(due).toISOString() : undefined,
        notes,
        date,
      });
      setReceipt({
        buyer: buyer.trim(),
        product: shownBrand(product.name, product),
        qty: `${bags(qtyTon * perTon)} ${t('bags')}`,
        total: `${money(sale?.total_amount ?? qtyTon * priceTon)} ${t('sum')}`,
        doc: String(sale?.doc_number || ''),
      });
      setQty('');
      setNotes('');
      toast(t('saved'));
      await onChanged();
    } catch (err) {
      setError(errorText(err, t('error')));
    } finally {
      setBusy(false);
    }
  }

  const recent = desk.sales.filter((row) => row.status !== 'cancelled').slice(0, 40);

  return (
    <div className="page">
      <div className="page-head"><h1>{t('navSales')}</h1></div>
      {receipt && <Receipt title={t('receiptSale')} onClose={() => setReceipt(null)} lines={[
        { label: t('buyer'), value: receipt.buyer },
        { label: t('brandCol'), value: receipt.product },
        { label: t('qty'), value: receipt.qty },
        { label: t('total'), value: receipt.total },
        { label: '№', value: receipt.doc },
      ]} />}
      <div className="grid-form">
        <section className="panel form-panel">
          <h2>{t('newSale')}</h2>
          <form className="form" onSubmit={submit}>
            <BrandSelect products={desk.products} stock={desk.stock} value={productId} onChange={setProductId} />
            <Field label={t('buyer')}>
              <input list="buyer-list" value={buyer} onChange={(event) => setBuyer(event.target.value)} placeholder={t('pickBuyer')} required />
              <datalist id="buyer-list">
                {desk.buyers.map((row) => <option key={row.id} value={row.name} />)}
              </datalist>
            </Field>
            {buyer.trim() && !known && (
              <Field label={`${t('buyerNew')} · ${t('phone')}`}>
                <input value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="+998" />
              </Field>
            )}
            <QtyField unit={unit} setUnit={setUnit} value={qty} setValue={setQty} product={product} />
            {product && <p className={short ? 'err' : 'muted'}>{t('inStock', { n: `${bags(stockTon * perTon)} ${t('bags')}` })}</p>}
            <div className="form-row">
              <Field label={t('pricePerBag')}>
                <input type="number" min="0" step="100" value={priceBag} onChange={(event) => setPriceBag(event.target.value)} required />
              </Field>
              <Field label={t('date')}>
                <input type="date" value={date} onChange={(event) => setDate(event.target.value)} required />
              </Field>
            </div>
            <div className="field">
              <span>{t('payment')}</span>
              <Seg big value={pay} onChange={setPay} options={[{ value: 'paid', label: t('paid') }, { value: 'credit', label: t('credit') }]} />
            </div>
            {pay === 'credit' && (
              <Field label={t('promised')}>
                <input type="datetime-local" value={due} onChange={(event) => setDue(event.target.value)} required />
              </Field>
            )}
            <Field label={t('notes')}><input value={notes} onChange={(event) => setNotes(event.target.value)} /></Field>
            {error && <p className="err">{error}</p>}
            <div className="form-foot">
              <strong>{money(qtyTon * priceTon)} {t('sum')}</strong>
              <button className="btn" disabled={busy}>{busy ? <i className="btn-spin" /> : t('save')}</button>
            </div>
          </form>
        </section>

        <section className="panel">
          <h2>{t('salesList')}</h2>
          {recent.length === 0 && <Empty text={t('noSales')} />}
          <ul className="list">
            {recent.map((row) => {
              const rowProduct = products.get(Number(row.product_id));
              const rowPerTon = bagsPerTon(rowProduct);
              return (
                <li key={row.id}>
                  <div>
                    <b>{buyers.get(Number(row.buyer_id)) || '—'}</b>
                    <span className="sub">{shownDay(row.doc_date)} · {rowProduct?.name ? shownBrand(rowProduct.name, rowProduct) : '—'}</span>
                  </div>
                  <div className="end">
                    <b>{bags(Number(row.qty_ton) * rowPerTon)} {t('bags')}</b>
                    <span className="sub">{tons(row.qty_ton)} {t('tons')} · {money(row.total_amount)} {t('sum')}</span>
                  </div>
                  <span className={row.debt_id ? 'pill strong' : 'pill'}>{row.debt_id ? t('credit') : t('paid')}</span>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}

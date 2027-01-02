import { FormEvent, useEffect, useState } from 'react';
import { createSale, findOrCreateParty, get, send } from '../api';
import { Empty, errorText, Field, PageProps, Seg } from '../components/ui';
import { usePrefs } from '../prefs';
import { bags, bagsPerTon, inDays, localDay, localInput, money, partyIndex, productIndex, shownBrand, shownDay } from './format';
import { BrandSelect } from './shared';
import { Receipt } from '../components/Receipt';

export function lastPriceTon(sales: Record<string, any>[], productId: number) {
  const row = sales.find((sale) => Number(sale.product_id) === productId && sale.status !== 'cancelled');
  return row ? Number(row.unit_price_ton || 0) : 0;
}

export function Sales({ desk, token, boss, onChanged, toast }: PageProps) {
  const { t } = usePrefs();
  const [productId, setProductId] = useState('');
  const [buyer, setBuyer] = useState('');
  const [unitBags, setUnitBags] = useState('');
  const [priceBag, setPriceBag] = useState('');
  const [loader, setLoader] = useState('');
  const [loaderBags, setLoaderBags] = useState('');
  const [pay, setPay] = useState<'paid' | 'credit'>('paid');
  const [due, setDue] = useState(localInput(inDays(7)));
  const [date, setDate] = useState(localDay());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [rate, setRate] = useState(0);
  const [below, setBelow] = useState(false);
  const [query, setQuery] = useState('');
  const [from, setFrom] = useState('');
  const [found, setFound] = useState(desk.sales);
  const [receipt, setReceipt] = useState<{ buyer: string; product: string; qty: string; total: string; loader: string } | null>(null);
  const products = productIndex(desk);
  const buyers = partyIndex(desk.buyers);
  const product = products.get(Number(productId));
  const perTon = bagsPerTon(product);
  const qty = Number(unitBags || 0);
  const loaded = loaderBags === '' ? qty : Number(loaderBags);
  const stockBags = Number(desk.stock.find((row) => Number(row.product_id) === Number(productId))?.stock_ton || 0) * perTon;
  const short = Boolean(product) && qty > stockBags + 1e-9;
  const saleSum = qty * Number(priceBag || 0);
  const loaderSum = loaded * rate;

  useEffect(() => {
    get(token, '/loader-rate').then((data) => setRate(Number(data?.loader_rate_per_bag || 0))).catch(() => setRate(0));
  }, [token]);

  useEffect(() => {
    if (!productId) return;
    const chosen = products.get(Number(productId));
    if (Number(chosen?.sale_price_bag) > 0) setPriceBag(String(Math.round(Number(chosen?.sale_price_bag))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId]);

  useEffect(() => {
    if (!productId || !(Number(priceBag) > 0)) {
      setBelow(false);
      return;
    }
    get(token, `/price-check?product_id=${productId}&sale_price_bag=${Number(priceBag)}`)
      .then((data) => setBelow(Boolean(data?.below_cost)))
      .catch(() => setBelow(false));
  }, [token, productId, priceBag]);

  useEffect(() => {
    setFound(desk.sales);
  }, [desk.sales]);

  async function search() {
    const params = new URLSearchParams({ page: '1', page_size: '200' });
    if (query.trim()) params.set('search', query.trim());
    if (from) {
      params.set('from', from);
      params.set('to', from);
    }
    const data = await get(token, `/sales?${params}`);
    setFound(Array.isArray(data) ? data : []);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!product || qty <= 0 || !(Number(priceBag) > 0)) {
      setError(t('required'));
      return;
    }
    if (pay === 'credit' && !buyer.trim()) {
      setError(t('required'));
      return;
    }
    if (!(rate > 0)) {
      setError(t('loaderRateAsk'));
      return;
    }
    if (short) {
      setError(`${t('notEnough')}: ${bags(stockBags)} ${t('bags')}`);
      return;
    }
    if (qty > 100000 || loaded < 0 || loaded > 100000) {
      setError(t('required'));
      return;
    }
    if (below && !window.confirm(t('belowCost'))) return;
    setBusy(true);
    setError('');
    try {
      const buyerId = buyer.trim() ? await findOrCreateParty(token, desk.buyers, buyer, '', 'buyer') : 0;
      const sale = await createSale(token, {
        buyerId,
        productId: Number(productId),
        qtyTon: qty / perTon,
        priceTon: Math.round(Number(priceBag) * perTon * 100) / 100,
        credit: pay === 'credit',
        dueAt: pay === 'credit' ? new Date(due).toISOString() : undefined,
        date,
        loaderName: loader.trim(),
        loaderBags: loaded,
      });
      setReceipt({
        buyer: buyer.trim() || t('buyerOptional'),
        product: shownBrand(product.name, product),
        qty: `${bags(qty)} ${t('bags')}`,
        total: `${money(sale?.total_amount ?? saleSum)} ${t('sum')}`,
        loader: `${money(sale?.loader_pay ?? loaderSum)} ${t('sum')}`,
      });
      setUnitBags('');
      setLoaderBags('');
      toast(t('saved'));
      await onChanged();
    } catch (err) {
      setError(errorText(err, t('error')));
    } finally {
      setBusy(false);
    }
  }

  async function cancelRow(row: Record<string, any>) {
    if (!window.confirm(t('cancelConfirm'))) return;
    try {
      if (boss) await send(token, 'POST', `/sales/${row.id}/cancel`, {}, t('cancelSale'));
      else {
        await send(token, 'POST', '/cancel-requests', { kind: 'sale', id: Number(row.id) });
        toast(t('cancelAsked'));
        return;
      }
      toast(t('cancelled'));
      await onChanged();
    } catch (err) {
      setError(errorText(err, t('error')));
    }
  }

  const recent = found.filter((row) => row.status !== 'cancelled').slice(0, 60);

  return (
    <div className="page">
      <div className="page-head"><h1>{t('navSales')}</h1></div>
      {receipt && <Receipt title={t('receiptSale')} onClose={() => setReceipt(null)} lines={[
        { label: t('buyer'), value: receipt.buyer },
        { label: t('brandCol'), value: receipt.product },
        { label: t('qty'), value: receipt.qty },
        { label: t('saleTotal'), value: receipt.total },
        { label: t('loaderPay'), value: receipt.loader },
      ]} />}
      <div className="grid-form">
        <section className="panel form-panel">
          <h2>{t('newSale')}</h2>
          {!(rate > 0) && <p className="err">{t('loaderRateAsk')}</p>}
          <form className="form" onSubmit={submit} noValidate>
            <BrandSelect products={desk.products} stock={desk.stock} value={productId} onChange={setProductId} />
            <Field label={t('qty')}>
              <input type="number" min="1" max="100000" step="1" value={unitBags} onChange={(event) => { setUnitBags(event.target.value); setLoaderBags(event.target.value); }} required />
            </Field>
            {product && <p className={short ? 'err' : 'muted'}>{t('inStock', { n: `${bags(stockBags)} ${t('bags')}` })}</p>}
            <Field label={t('buyerOptional')}>
              <input list="buyer-list" value={buyer} onChange={(event) => setBuyer(event.target.value)} placeholder={t('pickBuyer')} />
              <datalist id="buyer-list">
                {desk.buyers.map((row) => <option key={row.id} value={row.name} />)}
              </datalist>
            </Field>
            <div className="form-row">
              <Field label={t('loaderName')}>
                <input list="loader-list" value={loader} onChange={(event) => setLoader(event.target.value)} />
                <datalist id="loader-list">
                  {desk.loaders.map((row) => <option key={row.id} value={row.full_name || row.name} />)}
                </datalist>
              </Field>
              <Field label={t('loaderBags')}>
                <input type="number" min="0" max="100000" step="1" value={loaderBags} onChange={(event) => setLoaderBags(event.target.value)} />
              </Field>
            </div>
            <Field label={t('pricePerBag')}>
              <input type="number" min="1" step="100" value={priceBag} onChange={(event) => setPriceBag(event.target.value)} required />
            </Field>
            {below && <p className="err">{t('belowCost')}</p>}
            <div className="field">
              <span>{t('payment')}</span>
              <Seg big value={pay} onChange={setPay} options={[{ value: 'paid', label: t('paid') }, { value: 'credit', label: t('credit') }]} />
            </div>
            {pay === 'credit' && (
              <Field label={t('promised')}>
                <input type="datetime-local" value={due} onChange={(event) => setDue(event.target.value)} required />
              </Field>
            )}
            <Field label={t('date')}>
              <input type="date" value={date} onChange={(event) => setDate(event.target.value)} required />
            </Field>
            {error && <p className="err">{error}</p>}
            <div className="form-foot">
              <div>
                <strong>{t('saleTotal')}: {money(saleSum)} {t('sum')}</strong>
                <p className="muted">{t('loaderPay')}: {money(loaderSum)} {t('sum')}</p>
              </div>
              <button className="btn" disabled={busy || !(rate > 0)}>{busy ? <i className="btn-spin" /> : t('save')}</button>
            </div>
          </form>
        </section>

        <section className="panel">
          <h2>{t('salesList')}</h2>
          <div className="form-row">
            <Field label={t('searchBuyer')}>
              <input value={query} onChange={(event) => setQuery(event.target.value)} />
            </Field>
            <Field label={t('date')}>
              <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
            </Field>
          </div>
          <button type="button" className="btn soft sm" onClick={() => search().catch((err) => setError(errorText(err, t('error'))))}>{t('searchBuyer')}</button>
          {recent.length === 0 && <Empty text={t('noSales')} />}
          <ul className="list">
            {recent.map((row) => {
              const rowProduct = products.get(Number(row.product_id));
              return (
                <li key={row.id}>
                  <div>
                    <b>{buyers.get(Number(row.buyer_id)) || row.buyer_name || '—'}</b>
                    <span className="sub">{shownDay(row.doc_date)} · {rowProduct?.name ? shownBrand(rowProduct.name, rowProduct) : '—'}{row.loader_name ? ` · ${row.loader_name}` : ''}</span>
                  </div>
                  <div className="end">
                    <b>{bags(Number(row.qty_pcs || 0))} {t('bags')}</b>
                    <span className="sub">{money(row.total_amount)} {t('sum')}</span>
                  </div>
                  <span className={row.debt_id ? 'pill strong' : 'pill'}>{row.debt_id ? t('credit') : t('paid')}</span>
                  <button type="button" className="btn ghost sm" onClick={() => cancelRow(row)}>{boss ? t('cancelSale') : t('askCancel')}</button>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}

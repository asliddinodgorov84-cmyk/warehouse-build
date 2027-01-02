import { FormEvent, useState } from 'react';
import { Row, send } from '../api';
import { Empty, errorText, Field, PageProps, useRemote } from '../components/ui';
import { usePrefs } from '../prefs';
import { withoutScenario } from '../scenarioFilter';
import { bags, bagsPerTon, localDay, productIndex, shownBrand, shownDay, tons } from './format';
import { BrandSelect, QtyField, toTons, Unit } from './shared';
import type { Key } from '../i18n';

const reasons: Key[] = ['reasonTorn', 'reasonWet', 'reasonHard', 'reasonOther'];

export function WriteOffs({ desk, token, onChanged, toast }: PageProps) {
  const { t } = usePrefs();
  const [list, , reload] = useRemote<Row[]>(token, '/ledger/writeoffs?limit=50', []);
  const [productId, setProductId] = useState('');
  const [unit, setUnit] = useState<Unit>('bags');
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState<Key>('reasonTorn');
  const [text, setText] = useState('');
  const [date, setDate] = useState(localDay());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const products = productIndex(desk);
  const product = products.get(Number(productId));
  const qtyTon = toTons(unit, qty, product);
  const why = reason === 'reasonOther' ? text.trim() : [t(reason), text.trim()].filter(Boolean).join(': ');

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!product || qtyTon <= 0 || why.length < 3) {
      setError(t('required'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      await send(token, 'POST', '/ledger/writeoffs', { product_id: Number(productId), qty_ton: qtyTon, reason: why, doc_date: date });
      setQty('');
      setText('');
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
      <div className="page-head"><h1>{t('writeoffsTitle')}</h1></div>
      <div className="grid-form">
        <section className="panel">
          <h2>{t('newWriteoff')}</h2>
          <form className="form" onSubmit={submit}>
            <BrandSelect products={desk.products} stock={desk.stock} value={productId} onChange={setProductId} />
            <QtyField unit={unit} setUnit={setUnit} value={qty} setValue={setQty} product={product} />
            <div className="field">
              <span>{t('reason')}</span>
              <div className="assist-taps" style={{ flexWrap: 'wrap' }}>
                {reasons.map((key) => (
                  <button key={key} type="button" className={reason === key ? 'on' : ''} aria-pressed={reason === key} onClick={() => setReason(key)}
                    style={reason === key ? { background: 'var(--accent)', color: 'var(--accent-text)', borderColor: 'var(--accent)' } : undefined}>
                    {t(key)}
                  </button>
                ))}
              </div>
            </div>
            <Field label={t('reasonText')}>
              <input value={text} onChange={(event) => setText(event.target.value)} required={reason === 'reasonOther'} />
            </Field>
            <Field label={t('date')}><input type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></Field>
            {error && <p className="err">{error}</p>}
            <button className="btn wide" disabled={busy}>{busy ? <i className="btn-spin" /> : t('save')}</button>
          </form>
        </section>

        <section className="panel">
          <h2>{t('writeoffsList')}</h2>
          {withoutScenario(list).length === 0 && <Empty text={t('noWriteoffs')} />}
          <ul className="list">
            {withoutScenario(list).map((row) => (
              <li key={row.id}>
                <div>
                  <b>{shownBrand(row.product_name, row)}</b>
                  <span className="sub">{shownDay(row.doc_date)} · {row.reason}</span>
                </div>
                <div className="end">
                  <b>{bags(Number(row.qty_ton) * bagsPerTon(products.get(Number(row.product_id))))} {t('bags')}</b>
                  <span className="sub">{tons(row.qty_ton)} {t('tons')}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

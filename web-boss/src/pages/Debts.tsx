import { FormEvent, useState } from 'react';
import { Row, send } from '../api';
import { Empty, errorText, Field, PageProps, Seg, Sheet, useRemote } from '../components/ui';
import { usePrefs } from '../prefs';
import { withoutScenario } from '../scenarioFilter';
import { dateTime, localInput, money, shownBrand } from './format';
import { downloadCsv, downloadExcel } from '../exportTable';
import { Receipt } from '../components/Receipt';

type Method = 'cash' | 'card' | 'transfer';

/** Tons that go with a money payment, so the debt closes when both reach zero. */
export function paymentTons(debt: Row, amount: number) {
  const remainMoney = Number(debt.remain_money || 0);
  const remainTon = Number(debt.remain_ton || 0);
  if (amount >= remainMoney - 0.005) return Math.max(remainTon, 0.001);
  // Round down and keep a little back, so tons never run out before the money does.
  const share = Math.floor(Number(debt.amount_ton || 0) * (amount / Number(debt.amount_money || 1)) * 1000) / 1000;
  return Math.max(0.001, Math.min(Math.max(0.001, remainTon - 0.001), share));
}

export function Debts({ token, onChanged, toast }: PageProps) {
  const { t } = usePrefs();
  const [raw, loading, reload] = useRemote<Row[]>(token, '/ledger/debts', []);
  const [paying, setPaying] = useState<Row | null>(null);
  const [moving, setMoving] = useState<Row | null>(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<Method>('cash');
  const [comment, setComment] = useState('');
  const [due, setDue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<{ buyer: string; amount: string; method: string } | null>(null);
  const debts = withoutScenario(raw);
  const total = debts.reduce((sum, row) => sum + Number(row.remain_money || 0), 0);
  const late = debts.filter((row) => row.is_overdue);

  function openPay(row: Row) {
    setPaying(row);
    setAmount(String(Math.round(Number(row.remain_money || 0))));
    setMethod('cash');
    setComment('');
    setError('');
  }

  function openMove(row: Row) {
    setMoving(row);
    const next = new Date();
    next.setDate(next.getDate() + 7);
    next.setHours(18, 0, 0, 0);
    setDue(localInput(next));
    setComment('');
    setError('');
  }

  async function pay(event: FormEvent) {
    event.preventDefault();
    if (!paying) return;
    const value = Number(amount || 0);
    if (value <= 0) {
      setError(t('required'));
      return;
    }
    setBusy(true);
    try {
      await send(token, 'POST', `/debts/${paying.id}/payment`, {
        debt_id: Number(paying.id),
        amount_money: Math.min(value, Number(paying.remain_money)),
        amount_ton: paymentTons(paying, value),
        payment_method: method,
        notes: comment,
      }, comment.trim().length >= 3 ? comment.trim() : t('payDefaultReason'));
      setReceipt({ buyer: String(paying.buyer_name), amount: `${money(Math.min(value, Number(paying.remain_money)))} ${t('sum')}`, method: t(method) });
      setPaying(null);
      toast(t('saved'));
      await Promise.all([reload(), onChanged()]);
    } catch (err) {
      setError(errorText(err, t('error')));
    } finally {
      setBusy(false);
    }
  }

  async function move(event: FormEvent) {
    event.preventDefault();
    if (!moving || !due) return;
    setBusy(true);
    try {
      await send(token, 'PUT', `/ledger/debts/${moving.id}/due`, { due_at: new Date(due).toISOString() },
        comment.trim().length >= 3 ? comment.trim() : t('dueDefaultReason'));
      setMoving(null);
      toast(t('saved'));
      await Promise.all([reload(), onChanged()]);
    } catch (err) {
      setError(errorText(err, t('error')));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1>{t('debtsTitle')}</h1>
        <p className="muted">{money(total)} {t('sum')} · {t('debtsHint', { n: debts.length, late: late.length })}</p>
        <div className="export-actions">
          <button type="button" className="btn soft sm" onClick={() => downloadCsv('dolgi.csv', [t('buyer'), t('total'), t('promised')], debts.map((row) => [row.buyer_name, row.remain_money, row.due_at]))}>{t('exportCsv')}</button>
          <button type="button" className="btn soft sm" onClick={() => downloadExcel('dolgi.xls', [t('buyer'), t('total'), t('promised')], debts.map((row) => [row.buyer_name, row.remain_money, row.due_at]))}>{t('exportExcel')}</button>
        </div>
      </div>
      {receipt && <Receipt title={t('receiptPay')} onClose={() => setReceipt(null)} lines={[
        { label: t('buyer'), value: receipt.buyer },
        { label: t('total'), value: receipt.amount },
        { label: t('payment'), value: receipt.method },
      ]} />}

      <section className="panel">
        <h2>{t('whoOwes')}</h2>
        {!loading && debts.length === 0 && <Empty text={t('noDebts')} />}
        <ul className="list">
          {debts.map((row) => (
            <li key={row.id} className={row.is_overdue ? 'late' : undefined}>
              <div>
                <b>{row.buyer_name}</b>
                <span className="sub">
                  {shownBrand(row.product_name, row)} · {t('debtTaken')}: {money(row.amount_money)} {t('sum')}
                  {row.buyer_phone && <> · {row.buyer_phone}</>}
                </span>
                <span className="sub">
                  {t('promised')}: {row.due_at ? dateTime(row.due_at) : t('noDue')}
                </span>
              </div>
              <div className="end" style={{ display: 'grid', gap: 6, justifyItems: 'end' }}>
                <b>{money(row.remain_money)} {t('sum')}</b>
                <span style={{ display: 'flex', gap: 6 }}>
                  {row.is_overdue && <span className="pill warn">{t('daysLate', { n: row.days_late })}</span>}
                  {Number(row.age_days) > 30 && <span className="pill">{t('oldDebt')}</span>}
                </span>
                <span style={{ display: 'flex', gap: 6 }}>
                  <button type="button" className="btn soft sm" onClick={() => openMove(row)}>{t('changeDue')}</button>
                  <button type="button" className="btn sm" onClick={() => openPay(row)}>{t('payDebt')}</button>
                </span>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {paying && (
        <Sheet title={`${t('payDebt')}: ${paying.buyer_name}`} onClose={() => setPaying(null)}>
          <form className="form" onSubmit={pay}>
            <p className="muted">{t('debtLeft')}: {money(paying.remain_money)} {t('sum')}</p>
            <Field label={t('payAmount')}>
              <input type="number" min="1" step="100" max={Math.ceil(Number(paying.remain_money))} value={amount} onChange={(event) => setAmount(event.target.value)} autoFocus />
            </Field>
            <div className="field">
              <span>{t('method')}</span>
              <Seg value={method} onChange={setMethod} options={[{ value: 'cash', label: t('cash') }, { value: 'card', label: t('card') }, { value: 'transfer', label: t('transfer') }]} />
            </div>
            <Field label={t('payReason')}><input value={comment} onChange={(event) => setComment(event.target.value)} placeholder={t('payDefaultReason')} /></Field>
            {error && <p className="err">{error}</p>}
            <button className="btn wide" disabled={busy}>{busy ? <i className="btn-spin" /> : t('confirm')}</button>
          </form>
        </Sheet>
      )}

      {moving && (
        <Sheet title={`${t('changeDue')}: ${moving.buyer_name}`} onClose={() => setMoving(null)}>
          <form className="form" onSubmit={move}>
            <Field label={t('promised')}>
              <input type="datetime-local" value={due} onChange={(event) => setDue(event.target.value)} required autoFocus />
            </Field>
            <Field label={t('reason')}><input value={comment} onChange={(event) => setComment(event.target.value)} placeholder={t('dueDefaultReason')} /></Field>
            {error && <p className="err">{error}</p>}
            <button className="btn wide" disabled={busy}>{busy ? <i className="btn-spin" /> : t('save')}</button>
          </form>
        </Sheet>
      )}
    </div>
  );
}

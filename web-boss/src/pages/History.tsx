import { useMemo, useState } from 'react';
import { PageProps, useRemote } from '../components/ui';
import { usePrefs } from '../prefs';
import { bags, localDay, money, shownBrand, shownDay } from './format';
import { downloadExcel } from '../exportTable';
import type { Key } from '../i18n';

function personName(value: unknown, t: (key: Key) => string) {
  const text = String(value || '');
  if (!text || text === 'Без имени' || text === 'Без поставщика') return t('noName');
  if (text === 'Руководитель' || text === 'boss') return t('roleBoss');
  if (text === 'Администратор' || text === 'admin') return t('roleSeller');
  return text;
}

export function History({ token, boss }: PageProps) {
  const { t } = usePrefs();
  const [from, setFrom] = useState(localDay());
  const [to, setTo] = useState(localDay());
  const [brand, setBrand] = useState('');
  const [person, setPerson] = useState('');
  const path = `/history?from=${from}&to=${to}&brand=${encodeURIComponent(brand)}&person=${encodeURIComponent(person)}`;
  const [rows] = useRemote<Record<string, any>[]>(token, path, []);
  const list = Array.isArray(rows) ? rows.filter((row) => row.status !== 'cancelled') : [];
  const totals = useMemo(() => {
    const live = list;
    return {
      inn: live.filter((row) => row.kind === 'receipt').reduce((sum, row) => sum + Number(row.qty_pcs || 0), 0),
      out: live.filter((row) => row.kind === 'sale').reduce((sum, row) => sum + Number(row.qty_pcs || 0), 0),
      sold: live.filter((row) => row.kind === 'sale').reduce((sum, row) => sum + Number(row.amount || 0), 0),
    };
  }, [list]);

  return (
    <div className="page">
      <div className="page-head"><h1>{t('navHistory')}</h1></div>
      <div className="form-row">
        <label className="field"><span>{t('date')}</span><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
        <label className="field"><span>{t('date')}</span><input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
        <label className="field"><span>{t('brandCol')}</span><input value={brand} onChange={(event) => setBrand(event.target.value)} /></label>
        <label className="field"><span>{t('historyPerson')}</span><input value={person} onChange={(event) => setPerson(event.target.value)} /></label>
      </div>
      <section className="cards">
        <article className="card metric"><span>{t('historyIn')}</span><strong>{bags(totals.inn)} {t('bags')}</strong></article>
        <article className="card metric"><span>{t('historyOut')}</span><strong>{bags(totals.out)} {t('bags')}</strong></article>
        <article className="card metric"><span>{t('historySold')}</span><strong>{money(totals.sold)} {t('sum')}</strong></article>
      </section>
      <button type="button" className="btn soft sm" onClick={() => downloadExcel(`istoriya-${from}-${to}.xls`, [t('date'), t('brandCol'), t('qty'), t('historyPerson'), t('recordedBy'), t('saleTotal')], list.map((row) => [row.doc_date, shownBrand(row.product_name, row), row.qty_pcs, row.person, row.employee, row.amount ?? '']))}>{t('exportExcel')}</button>
      <ul className="list">
        {list.map((row) => (
          <li key={`${row.kind}-${row.id}`}>
            <div>
              <b>{row.kind === 'receipt' ? t('historyIn') : t('historyOut')} · {shownBrand(row.product_name, row)}</b>
              <span className="sub">{shownDay(row.doc_date)} · {personName(row.person, t)} · {t('recordedBy')}: {personName(row.employee, t)}</span>
            </div>
            <div className="end">
              <b>{bags(Number(row.qty_pcs || 0))} {t('bags')}</b>
              {(boss || row.kind === 'sale') && row.amount != null && <span className="sub">{money(row.amount)} {t('sum')}</span>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

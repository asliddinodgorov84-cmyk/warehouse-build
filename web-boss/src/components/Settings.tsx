import { FormEvent, useEffect, useState } from 'react';
import { get, loadSettings, Row, saveSettings, send } from '../api';
import { usePrefs } from '../prefs';
import { dateTime, shownBrand } from '../pages/format';
import type { Key } from '../i18n';
import { Sheet, errorText } from './ui';

const auditKeys: Record<string, Key> = {
  'create/staff': 'auditStaff',
  'price/sale': 'auditSalePrice',
  'price/receipt': 'auditReceiptPrice',
  'writeoff/write_off': 'auditWriteoff',
  'inventory/inventory_count': 'auditInventory',
  'debt_due/debt': 'auditDebtDue',
  'create/brand': 'auditBrandCreate',
  'update/brand': 'auditBrandUpdate',
  'hidden/brand': 'auditBrandHidden',
  'deleted/brand': 'auditBrandDeleted',
};

type Brand = Row & {
  id: number;
  name_ru: string;
  name_uz: string;
  name_tg: string;
  sale_price_bag: number | null;
  bag_kg: number;
  is_active: boolean;
  has_history: boolean;
  stock_ton: number;
};

export function Settings({ token, open, onClose, toast }: {
  token: string;
  open: boolean;
  onClose: () => void;
  toast: (text: string) => void;
}) {
  const { t } = usePrefs();
  const [time, setTime] = useState('20:00');
  const [tz, setTz] = useState('Asia/Dushanbe');
  const [rate, setRate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [staffUser, setStaffUser] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [audit, setAudit] = useState<{ id: number; action: string; entity: string; created_at: string }[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [nameRu, setNameRu] = useState('');
  const [nameUz, setNameUz] = useState('');
  const [nameTg, setNameTg] = useState('');
  const [bagKg, setBagKg] = useState('50');
  const [minBags, setMinBags] = useState('0');
  const [price, setPrice] = useState('');

  useEffect(() => {
    if (!open) return;
    let alive = true;
    void (async () => {
      try {
        const settings = await loadSettings(token);
        if (!alive) return;
        setTime(settings.daily_report_time);
        setTz(settings.daily_report_tz);
        setRate(settings.loader_rate_per_bag);
        setError('');
        const rows = await get(token, '/ledger/audit-logs?limit=12');
        if (alive && Array.isArray(rows)) setAudit(rows);
        const brandRows = await get(token, '/ledger/brands');
        if (alive && Array.isArray(brandRows)) setBrands(brandRows);
      } catch (err) {
        if (alive) setError(errorText(err, t('error')));
      }
    })();
    return () => { alive = false; };
  }, [open, token, t]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await saveSettings(token, time, rate);
      toast(t('settingsSaved'));
      onClose();
    } catch (err) {
      setError(errorText(err, t('error')));
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;
  return (
    <Sheet title={t('settingsTitle')} onClose={onClose} menu>
      <form className="form" onSubmit={onSubmit}>
        <p className="muted">{t('settingsDailyHint')}</p>
        <label className="field">
          <span>{t('settingsDailyTime')}</span>
          <input type="time" value={time} onChange={(event) => setTime(event.target.value || '20:00')} required />
        </label>
        <p className="muted">{t('settingsDailyTz', { tz })}</p>
        <label className="field">
          <span>{t('loaderRate')}</span>
          <input type="number" min="1" step="100" value={rate} onChange={(event) => setRate(event.target.value)} placeholder={t('loaderRateAsk')} />
        </label>
        {!rate && <p className="muted">{t('loaderRateHint')}</p>}
        {error && <p className="err">{error}</p>}
        <button className="btn" disabled={busy}>{busy ? <i className="btn-spin" /> : t('save')}</button>
      </form>
      <form className="form" onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setError('');
        try {
          await send(token, 'POST', '/staff', { username: staffUser, full_name: staffName, password: staffPassword });
          setStaffUser('');
          setStaffName('');
          setStaffPassword('');
          toast(t('staffAdded'));
        } catch (err) {
          setError(errorText(err, t('error')));
        } finally {
          setBusy(false);
        }
      }}>
        <h2>{t('staffTitle')}</h2>
        <p className="muted">{t('staffHint')}</p>
        <label className="field"><span>{t('staffUser')}</span><input value={staffUser} onChange={(event) => setStaffUser(event.target.value)} required /></label>
        <label className="field"><span>{t('staffName')}</span><input value={staffName} onChange={(event) => setStaffName(event.target.value)} required /></label>
        <label className="field"><span>{t('staffPassword')}</span><input type="password" value={staffPassword} onChange={(event) => setStaffPassword(event.target.value)} minLength={8} required autoComplete="new-password" /></label>
        <button className="btn" disabled={busy}>{t('staffAdd')}</button>
      </form>
      <section>
        <h2>{t('brandsTitle')}</h2>
        <p className="muted">{t('brandsHint')}</p>
        <form className="form" onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError('');
          try {
            const sale = price.trim() === '' ? null : Number(price);
            await send(token, 'POST', '/ledger/brands', {
              name_ru: nameRu, name_uz: nameUz, name_tg: nameTg,
              bag_kg: Number(bagKg), min_bags: Number(minBags), sale_price_bag: sale,
            });
            setNameRu('');
            setNameUz('');
            setNameTg('');
            setPrice('');
            toast(t('brandSaved'));
            const brandRows = await get(token, '/ledger/brands');
            if (Array.isArray(brandRows)) setBrands(brandRows);
          } catch (err) {
            setError(errorText(err, t('error')));
          } finally {
            setBusy(false);
          }
        }}>
          <label className="field"><span>{t('brandNameRu')}</span><input value={nameRu} onChange={(event) => setNameRu(event.target.value)} required /></label>
          <label className="field"><span>{t('brandNameUz')}</span><input value={nameUz} onChange={(event) => setNameUz(event.target.value)} /></label>
          <label className="field"><span>{t('brandNameTg')}</span><input value={nameTg} onChange={(event) => setNameTg(event.target.value)} /></label>
          <label className="field"><span>{t('bagWeight')}</span><input type="number" min="1" step="1" value={bagKg} onChange={(event) => setBagKg(event.target.value)} required /></label>
          <label className="field"><span>{t('minBags')}</span><input type="number" min="0" step="1" value={minBags} onChange={(event) => setMinBags(event.target.value)} required /></label>
          <label className="field"><span>{t('brandPrice')}</span><input type="number" min="0" step="100" value={price} onChange={(event) => setPrice(event.target.value)} /></label>
          <button className="btn" disabled={busy}>{t('addBrand')}</button>
        </form>
        <ul className="list">
          {brands.map((brand) => (
            <li key={brand.id}>
              <form className="form" onSubmit={async (event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                const reason = String(form.get('reason') || '').trim();
                if (reason.length < 3) {
                  setError(t('reasonPrompt'));
                  return;
                }
                setBusy(true);
                setError('');
                try {
                  const rawPrice = String(form.get('price') || '').trim();
                  await send(token, 'PUT', `/ledger/brands/${brand.id}`, {
                    name_ru: String(form.get('name_ru') || ''),
                    name_uz: String(form.get('name_uz') || ''),
                    name_tg: String(form.get('name_tg') || ''),
                    sale_price_bag: rawPrice === '' ? null : Number(rawPrice),
                    is_active: brand.is_active,
                  }, reason);
                  toast(t('brandSaved'));
                  const brandRows = await get(token, '/ledger/brands');
                  if (Array.isArray(brandRows)) setBrands(brandRows);
                } catch (err) {
                  setError(errorText(err, t('error')));
                } finally {
                  setBusy(false);
                }
              }}>
                <b>{shownBrand(brand.name_ru, brand)}{brand.is_active ? '' : ` · ${t('brandHidden')}`}</b>
                <label className="field"><span>{t('brandNameRu')}</span><input name="name_ru" defaultValue={brand.name_ru} required /></label>
                <label className="field"><span>{t('brandNameUz')}</span><input name="name_uz" defaultValue={brand.name_uz} /></label>
                <label className="field"><span>{t('brandNameTg')}</span><input name="name_tg" defaultValue={brand.name_tg} /></label>
                <label className="field"><span>{t('brandPrice')}</span><input name="price" type="number" min="0" step="100" defaultValue={brand.sale_price_bag ?? ''} /></label>
                <label className="field"><span>{t('reason')}</span><input name="reason" required minLength={3} /></label>
                <button className="btn soft" disabled={busy}>{t('save')}</button>
                <button type="button" className="btn ghost" disabled={busy} onClick={async () => {
                  const reason = window.prompt(t('reasonPrompt')) || '';
                  if (reason.trim().length < 3) return;
                  setBusy(true);
                  setError('');
                  try {
                    await send(token, 'PUT', `/ledger/brands/${brand.id}`, {
                      name_ru: brand.name_ru, name_uz: brand.name_uz, name_tg: brand.name_tg,
                      sale_price_bag: brand.sale_price_bag, is_active: !brand.is_active,
                    }, reason.trim());
                    toast(brand.is_active ? t('brandHiddenDone') : t('brandSaved'));
                    const brandRows = await get(token, '/ledger/brands');
                    if (Array.isArray(brandRows)) setBrands(brandRows);
                  } catch (err) {
                    setError(errorText(err, t('error')));
                  } finally {
                    setBusy(false);
                  }
                }}>{brand.is_active ? t('brandHide') : t('brandShow')}</button>
                {!brand.has_history && <button type="button" className="btn ghost" disabled={busy} onClick={async () => {
                  const reason = window.prompt(t('reasonPrompt')) || '';
                  if (reason.trim().length < 3) return;
                  setBusy(true);
                  setError('');
                  try {
                    const result = await send(token, 'DELETE', `/ledger/brands/${brand.id}`, undefined, reason.trim());
                    toast(result?.result === 'hidden' ? t('brandHiddenDone') : t('brandRemoved'));
                    const brandRows = await get(token, '/ledger/brands');
                    if (Array.isArray(brandRows)) setBrands(brandRows);
                  } catch (err) {
                    setError(errorText(err, t('error')));
                  } finally {
                    setBusy(false);
                  }
                }}>{t('brandDelete')}</button>}
              </form>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2>{t('auditTitle')}</h2>
        {audit.length === 0 ? <p className="muted">{t('auditEmpty')}</p> : (
          <ul className="list">
            {audit.map((row) => (
              <li key={row.id}><b>{auditKeys[`${row.action}/${row.entity}`] ? t(auditKeys[`${row.action}/${row.entity}`]) : row.action}</b><span className="sub">{dateTime(row.created_at)}</span></li>
            ))}
          </ul>
        )}
      </section>
    </Sheet>
  );
}

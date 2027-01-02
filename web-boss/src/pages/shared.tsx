import { Row } from '../api';
import { Field, Seg } from '../components/ui';
import { usePrefs } from '../prefs';
import { bags, bagsPerTon, shownBrand, tons } from './format';

export type Unit = 'bags' | 'tons';

export function BrandSelect({ products, stock, value, onChange }: {
  products: Row[];
  stock: Row[];
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = usePrefs();
  const left = new Map(stock.map((row) => [Number(row.product_id), Number(row.stock_ton || 0)]));
  return (
    <Field label={t('brandCol')}>
      <select value={value} onChange={(event) => onChange(event.target.value)} required>
        <option value="">{t('pickBrand')}</option>
        {products.map((product) => (
          <option key={product.id} value={product.id}>
            {shownBrand(product.name, product)} — {bags((left.get(Number(product.id)) || 0) * bagsPerTon(product))} {t('bags')}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function QtyField({ unit, setUnit, value, setValue, product }: {
  unit: Unit;
  setUnit: (unit: Unit) => void;
  value: string;
  setValue: (value: string) => void;
  product?: Row;
}) {
  const { t } = usePrefs();
  const amount = Number(value || 0);
  const perTon = bagsPerTon(product);
  const other = unit === 'bags' ? `${tons(amount / perTon)} ${t('tons')}` : `${bags(amount * perTon)} ${t('bags')}`;
  return (
    <div className="field">
      <span>{t('qty')}</span>
      <div className="qty-row">
        <div className="stepper">
          <button type="button" aria-label="−" onClick={() => setValue(String(Math.max(0, Number((amount - (unit === 'bags' ? 1 : 0.1)).toFixed(3)))))}>−</button>
          <input type="number" min="0" step={unit === 'bags' ? '1' : '0.001'} value={value} onChange={(event) => setValue(event.target.value)} required />
          <button type="button" aria-label="+" onClick={() => setValue(String(Number((amount + (unit === 'bags' ? 1 : 0.1)).toFixed(3))))}>+</button>
        </div>
        <Seg value={unit} onChange={setUnit} options={[{ value: 'bags', label: t('bagsLong') }, { value: 'tons', label: t('tonsLong') }]} />
      </div>
      {amount > 0 && <span className="muted">= {other}</span>}
    </div>
  );
}

/** Tons for the API (3 decimals) from what the user typed. */
export function toTons(unit: Unit, value: string, product?: Row) {
  const amount = Number(value || 0);
  const raw = unit === 'bags' ? amount / bagsPerTon(product) : amount;
  return Math.round(raw * 1000) / 1000;
}

import { usePrefs } from '../prefs';

export type ReceiptLine = { label: string; value: string };

export function Receipt({ title, lines, onClose }: { title: string; lines: ReceiptLine[]; onClose: () => void }) {
  const { t } = usePrefs();
  return (
    <div className="receipt-layer" role="dialog" aria-label={title}>
      <div className="receipt-sheet">
        <h2>{title}</h2>
        <dl>
          {lines.map((line) => (
            <div key={line.label}>
              <dt>{line.label}</dt>
              <dd>{line.value}</dd>
            </div>
          ))}
        </dl>
        <div className="receipt-actions">
          <button type="button" className="btn" onClick={() => window.print()}>{t('printReceipt')}</button>
          <button type="button" className="btn ghost" onClick={onClose}>{t('close')}</button>
        </div>
      </div>
    </div>
  );
}

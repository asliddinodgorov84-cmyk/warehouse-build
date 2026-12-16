const mark = /сценари|scenario|qirg|кирг|қирғ/i;

function textOf(row: Record<string, unknown>) {
  return [row.name, row.buyer_name, row.full_name, row.loader_name, row.sku, row.doc_number, row.sale_doc_number, row.product_name, row.notes]
    .filter((value) => value != null)
    .join(' ');
}

export function isScenarioRow(row: Record<string, unknown>) {
  const blob = textOf(row);
  const sku = String(row.sku || '');
  const doc = String(row.doc_number || row.sale_doc_number || '');
  const name = String(row.name || row.full_name || '');
  return mark.test(blob) || /^SC-/i.test(sku) || /^SC-/i.test(doc) || /^Снаб \d{4,}$/.test(name) || /^Грузчик \d{4,}$/.test(name);
}

export function withoutScenario<T extends Record<string, unknown>>(rows: T[]) {
  return rows.filter((row) => !isScenarioRow(row));
}

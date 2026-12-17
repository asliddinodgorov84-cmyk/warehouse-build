import { Desk } from './api';
import { dayKey, localDay, money, sum, tons } from './pages/format';

type Lang = 'uz' | 'ru';

function todayKey() {
  const date = new Date();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function live(rows: Record<string, any>[]) {
  return rows.filter((row) => row.status !== 'cancelled');
}

export function language(question: string): Lang {
  const text = question.toLowerCase();
  if (/[ўқғҳ]|o['’‘]|g['’‘]|qoldiq|қолдиқ|ombor|омбор|sotuv|сотув|savdo|савдо|qarz|қарз|yukchi|юкчи|yuklovchi|hisobot|ҳисобот|hisob|ҳисоб|salom|salam|салом|салам|qancha|қанча|bugun|бугун|tovar|tolan|тўлан|yordam|ёрдам|jordam|sizga|сизга|nima|нима|qanday|qandoq|қандай|qanaqa|қанақа|hozir|hazir|ҳозир|tonna|тонна|dona|дона|pul|пул|jo['’]q|жўқ/.test(text)) return 'uz';
  return 'ru';
}

function stockReport(desk: Desk, lang: Lang) {
  const unit = lang === 'uz' ? 'tonna' : 'т';
  const piece = lang === 'uz' ? 'dona' : 'шт.';
  const lines = desk.stock
    .slice()
    .sort((a, b) => Number(b.stock_ton || 0) - Number(a.stock_ton || 0))
    .slice(0, 5)
    .map((row) => `${row.product_name || row.name || row.sku || (lang === 'uz' ? 'tovar' : 'товар')}: ${tons(row.stock_ton)} ${unit}`);
  const total = `${tons(sum(desk.stock, 'stock_ton'))} ${unit}, ${sum(desk.stock, 'stock_pcs').toFixed(0)} ${piece}`;
  if (lang === 'uz') {
    const top = lines[0];
    return top
      ? `Omborda hozir ${total} bor. Eng ko'pi ${top}.`
      : 'Omborda hozir tovar yo\'q.';
  }
  return [`Остаток: ${total}`, lines.length ? `Крупные позиции:\n${lines.join('\n')}` : 'Позиций на складе нет.'].join('\n');
}

function salesReport(desk: Desk, lang: Lang) {
  const sales = live(desk.sales).filter((row) => dayKey(row.doc_date) === todayKey());
  const buyers = new Map(desk.buyers.map((row) => [Number(row.id), String(row.name)]));
  const products = new Map(desk.products.map((row) => [Number(row.id), String(row.name)]));
  const who = lang === 'uz' ? 'xaridor' : 'покупатель';
  const whatName = lang === 'uz' ? 'tovar' : 'товар';
  const lines = sales.slice(0, 5).map((row) => {
    const where = buyers.get(Number(row.buyer_id)) || who;
    const what = products.get(Number(row.product_id)) || whatName;
    const unit = lang === 'uz' ? 'tonna' : 'т';
    const moneyWord = lang === 'uz' ? " so'm" : '';
    return `${what} dan ${tons(row.qty_ton)} ${unit}, xaridor ${where}, ${money(row.total_amount)}${moneyWord}.`;
  });
  const unit = lang === 'uz' ? 'tonna' : 'т';
  const piece = lang === 'uz' ? 'dona' : 'шт.';
  const head = `${tons(sum(sales, 'qty_ton'))} ${unit}, ${sum(sales, 'qty_pcs').toFixed(0)} ${piece}`;
  const cash = money(sum(sales, 'total_amount'));
  if (lang === 'uz') {
    if (!sales.length) return 'Bugun savdo yo\'q.';
    return `Bugun ${head} sotilgan, jami ${cash} so'm. ${lines[0] || ''}`;
  }
  return [`Продажи сегодня: ${head}`, `Сумма: ${cash}. Документов: ${sales.length}.`, lines.length ? lines.join('\n') : 'Сегодня продаж нет.'].join('\n');
}

function debtReport(desk: Desk, lang: Lang) {
  const who = lang === 'uz' ? 'xaridor' : 'покупатель';
  const lines = desk.overdue.slice(0, 5).map((row) => {
    const name = row.buyer_name || row.name || who;
    const unit = lang === 'uz' ? 'tonna' : 'т';
    const pay = lang === 'uz' ? ' so\'m' : '';
    return `${name}: ${tons(row.amount_ton || row.remaining_ton)} ${unit}, ${money(row.amount_money || row.remaining_money)}${pay}`;
  });
  if (lang === 'uz') {
    return lines.length
      ? `Muddati o'tgan qarz ${desk.overdue.length} ta. ${lines[0]}. Yaqin qarzi ${desk.soon.length} ta.`
      : 'Muddati o\'tgan qarz yo\'q.';
  }
  return [`Просрочено: ${desk.overdue.length}. Со сроком впереди: ${desk.soon.length}.`, lines.length ? lines.join('\n') : 'Просроченных долгов нет.'].join('\n');
}

function loaderReport(desk: Desk, lang: Lang) {
  const rows = desk.productivity.length ? desk.productivity : desk.loaders;
  const fallback = lang === 'uz' ? 'yukchi' : 'грузчик';
  const lines = rows.slice(0, 5).map((row) => {
    const name = row.loader_name || row.full_name || row.name || fallback;
    const moved = row.total_tons ?? row.tons_moved ?? 0;
    const earned = row.total_earnings ?? row.earnings ?? 0;
    const unit = lang === 'uz' ? 'tonna' : 'т';
    const pay = lang === 'uz' ? ' so\'m' : '';
    return `${name}: ${tons(moved)} ${unit}, ${money(earned)}${pay}`;
  });
  if (lang === 'uz') {
    return [`Yukchilar ${desk.loaders.length} ta.`, lines.length ? lines.join('\n') : 'Hali ish haqi yo\'q.'].join('\n');
  }
  return [`Грузчиков в списке: ${desk.loaders.length}.`, lines.length ? lines.join('\n') : 'Выработки пока нет.'].join('\n');
}

function yoqWord(word: string) {
  const head = word[0] || '';
  if (head === 'Й' || head === 'Ж') return 'Йоқ';
  if (head === head.toUpperCase() && head !== head.toLowerCase()) return 'Yoq';
  return 'yoq';
}

export function ferghana(text: string) {
  return text
    .replace(/йўқ|жўқ|jo['’]q|yo['’]q/gi, yoqWord)
    .replace(/\bhozir\b/gi, (word) => (word[0] === 'H' ? 'Hazir' : 'hazir'))
    .replace(/yapti/g, 'yotti')
    .replace(/\bqayerdan\b/g, 'qayoqdan')
    .replace(/\bqayerda\b/g, 'qayoqda')
    .replace(/\bqanday\b/g, 'qandoq')
    .replace(/\bqanaqa\b/g, 'qandoq')
    .replace(/\byana\b/g, 'jana')
    .replace(/\bYana\b/g, 'Jana')
    .replace(/\bsalom\b/gi, (word) => (word[0] === 'S' ? 'Salam' : 'salam'))
    .replace(/\bhaa\b/gi, (word) => (word[0] === 'H' ? 'Ha' : 'ha'))
    .replace(/\bha\b/gi, (word) => (word[0] === 'H' ? 'Ha' : 'ha'));
}

export function isTodayReport(question: string) {
  const text = question.toLowerCase();
  return /сегодняшн|bugungi|бугунги/.test(text)
    || /(сегодня|bugun|бугун).*(отч[её]т|hisobot|ҳисобот)|(отч[её]т|hisobot|ҳисобот).*(сегодня|bugun|бугун)/.test(text);
}

function openDebtRows(desk: Desk) {
  const rows = desk.openDebts.length
    ? desk.openDebts
    : [...desk.overdue, ...desk.soon.filter((row) => !desk.overdue.some((item) => item.id === row.id))];
  return rows.slice().sort((a, b) => String(a.due_at).localeCompare(String(b.due_at)));
}

function dueText(value: unknown, lang: Lang) {
  const date = new Date(String(value || ''));
  if (Number.isNaN(date.getTime())) return lang === 'uz' ? "muddat yozilmagan" : 'срок не указан';
  const day = localDay(date);
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  return `${day} ${time}`;
}

// Every number comes from the loaded desk; missing data is said out loud, never guessed.
export function todayBrief(desk: Desk, lang: Lang = 'ru') {
  const sales = live(desk.sales).filter((row) => dayKey(row.doc_date) === todayKey());
  const paid = sales.filter((row) => !row.debt_id);
  const credit = sales.filter((row) => row.debt_id);
  const debts = openDebtRows(desk);
  const now = Date.now();
  const debtLines = debts.slice(0, 8).map((row) => {
    const name = buyerName(desk, row);
    const late = new Date(String(row.due_at)).getTime() <= now;
    const when = dueText(row.due_at, lang);
    if (lang === 'uz') {
      return `${name}: ${money(row.amount_money)} so'm, ${tons(row.amount_ton)} tonna, muddat ${when}${late ? ", muddati o'tgan" : ''}`;
    }
    return `${name}: ${money(row.amount_money)} сум, ${tons(row.amount_ton)} т, до ${when}${late ? ' — просрочено' : ''}`;
  });
  const more = debts.length > debtLines.length ? debts.length - debtLines.length : 0;
  const stockKnown = desk.stock.length > 0;

  if (lang === 'uz') {
    return [
      `Bugungi hisobot, ${todayKey()}.`,
      sales.length
        ? `Sotildi: ${tons(sum(sales, 'qty_ton'))} tonna, ${sales.length} ta savdo, jami ${money(sum(sales, 'total_amount'))} so'm.`
        : "Bugun savdo yo'q.",
      credit.length
        ? `Qarzga: ${money(sum(credit, 'total_amount'))} so'm, ${tons(sum(credit, 'qty_ton'))} tonna.`
        : "Bugun qarzga sotilmagan.",
      `Kassada bugun: ${money(sum(paid, 'total_amount'))} so'm, to'langan savdolardan.`,
      stockKnown
        ? `Omborda qoldi: ${tons(sum(desk.stock, 'stock_ton'))} tonna.`
        : "Ombor qoldig'i haqida ma'lumot yo'q.",
      debtLines.length
        ? `Kim qarzdor:\n${debtLines.join('\n')}${more ? `\nYana ${more} ta qarz bor.` : ''}`
        : "Ochiq qarz yo'q.",
    ].join('\n');
  }
  return [
    `Отчёт за сегодня, ${todayKey()}.`,
    sales.length
      ? `Продано: ${tons(sum(sales, 'qty_ton'))} т, продаж ${sales.length}, на сумму ${money(sum(sales, 'total_amount'))} сум.`
      : 'Сегодня продаж нет.',
    credit.length
      ? `В долг: ${money(sum(credit, 'total_amount'))} сум, ${tons(sum(credit, 'qty_ton'))} т.`
      : 'Сегодня в долг не продавали.',
    `В кассе за сегодня: ${money(sum(paid, 'total_amount'))} сум (оплаченные продажи).`,
    stockKnown
      ? `Осталось на складе: ${tons(sum(desk.stock, 'stock_ton'))} т.`
      : 'Данных об остатке на складе нет.',
    debtLines.length
      ? `Кто должен и до какого срока:\n${debtLines.join('\n')}${more ? `\nИ ещё долгов: ${more}.` : ''}`
      : 'Открытых долгов нет.',
  ].join('\n');
}

export function dayReport(desk: Desk, lang: Lang = 'ru') {
  const text = [stockReport(desk, lang), salesReport(desk, lang), debtReport(desk, lang), loaderReport(desk, lang)].join('\n\n');
  return lang === 'uz' ? ferghana(text) : text;
}

export function tapTapUchet(desk: Desk, lang: Lang) {
  const sales = live(desk.sales);
  const buyers = new Map(desk.buyers.map((row) => [Number(row.id), String(row.name)]));
  const products = new Map(desk.products.map((row) => [Number(row.id), String(row.name)]));
  const lines = sales.slice(0, 8).map((row) => {
    const paid = !row.debt_id;
    const mark = lang === 'uz' ? (paid ? 'to\'landi' : 'to\'lanmadi') : (paid ? 'оплачено' : 'долг');
    const where = buyers.get(Number(row.buyer_id)) || (lang === 'uz' ? 'xaridor' : 'покупатель');
    const what = products.get(Number(row.product_id)) || (lang === 'uz' ? 'tovar' : 'товар');
    const unit = lang === 'uz' ? 'tonna' : 'т';
    return `${dayKey(row.doc_date)} · ${what} → ${where}: ${tons(row.qty_ton)} ${unit} · ${mark}`;
  });
  const unpaid = sales.filter((row) => row.debt_id).length;
  if (lang === 'uz') {
    return [
      'Hisobni oldim.',
      `Savdo ${sales.length} ta. To'lanmagani ${unpaid} ta.`,
      lines.length ? lines.join('\n') : 'Savdo yo\'q.',
    ].join('\n');
  }
  return [
    'Tap-tap учёт принят.',
    `Продаж: ${sales.length}. Не оплачено: ${unpaid}.`,
    lines.length ? lines.join('\n') : 'Продаж нет.',
  ].join('\n');
}

const botName = 'Yordamchi';

const uzOnes = ['nol', 'bir', 'ikki', 'uch', "to'rt", 'besh', 'olti', 'yetti', 'sakkiz', "to'qqiz"];
const uzTens = ['', "o'n", 'yigirma', "o'ttiz", 'qirq', 'ellik', 'oltmish', 'yetmish', 'sakson', "to'qson"];

function uzUnder100(value: number) {
  if (value < 10) return uzOnes[value];
  if (value < 20) return value === 10 ? "o'n" : `o'n ${uzOnes[value - 10]}`;
  const ten = Math.floor(value / 10);
  const one = value % 10;
  return one ? `${uzTens[ten]} ${uzOnes[one]}` : uzTens[ten];
}

function uzCardinal(value: number): string {
  const n = Math.floor(Math.abs(value));
  if (n < 100) return uzUnder100(n);
  if (n < 1000) {
    const hundreds = Math.floor(n / 100);
    const rest = n % 100;
    const head = hundreds === 1 ? 'bir yuz' : `${uzOnes[hundreds]} yuz`;
    return rest ? `${head} ${uzUnder100(rest)}` : head;
  }
  if (n < 1000000) {
    const thousands = Math.floor(n / 1000);
    const rest = n % 1000;
    const head = thousands === 1 ? 'bir ming' : `${uzCardinal(thousands)} ming`;
    return rest ? `${head} ${uzCardinal(rest)}` : head;
  }
  return String(n);
}

export function uzCyrillic(text: string) {
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const two = text.slice(i, i + 2);
    const prev = i === 0 ? ' ' : text[i - 1];
    const start = /[^A-Za-z]/.test(prev);
    if (/^o['’ʻ]/i.test(two)) {
      out += 'у';
      i += 1;
      continue;
    }
    if (/^g['’ʻ]/i.test(two)) {
      out += 'г';
      i += 1;
      continue;
    }
    if (/^sh/i.test(two)) {
      out += two[0] === 'S' ? 'Ш' : 'ш';
      i += 1;
      continue;
    }
    if (/^ch/i.test(two)) {
      out += two[0] === 'C' ? 'Ч' : 'ч';
      i += 1;
      continue;
    }
    if (start && /^yo/i.test(two)) {
      out += two[0] === 'Y' ? 'Ё' : 'ё';
      i += 1;
      continue;
    }
    if (start && /^yu/i.test(two)) {
      out += two[0] === 'Y' ? 'Ю' : 'ю';
      i += 1;
      continue;
    }
    if (start && /^ya/i.test(two)) {
      out += two[0] === 'Y' ? 'Я' : 'я';
      i += 1;
      continue;
    }
    if (start && /^ye/i.test(two)) {
      out += two[0] === 'Y' ? 'Е' : 'е';
      i += 1;
      continue;
    }
    const ch = text[i];
    const lower = ch.toLowerCase();
    const letters: Record<string, string> = {
      a: 'а', b: 'б', d: 'д', e: 'е', f: 'ф', g: 'г', h: 'х', i: 'и', j: 'ж', k: 'к', l: 'л', m: 'м', n: 'н', o: 'о', p: 'п', q: 'к', r: 'р', s: 'с', t: 'т', u: 'у', v: 'в', x: 'х', y: 'й', z: 'з',
    };
    const cyr = letters[lower];
    if (!cyr) {
      out += ch;
      continue;
    }
    out += ch === lower ? cyr : cyr.toUpperCase();
  }
  return out;
}

export function voiceUzbek(text: string) {
  return text
    .replace(/(\d{1,3}(?:[ \u00a0]\d{3})+|\d+)([.,](\d+))?/g, (_full, intPart: string, _mark?: string, frac?: string) => {
      const whole = Number(String(intPart).replace(/[ \u00a0]/g, ''));
      const head = uzCardinal(whole);
      if (!frac) return head;
      const trimmed = String(frac).replace(/0+$/, '');
      if (!trimmed) return head;
      return `${head} butun ${uzCardinal(Number(trimmed))}`;
    })
    .replace(/йўқ|жўқ/gi, 'йоқ')
    .replace(/jo['’]q|yo['’]q/gi, 'yoq')
    .replace(/[\n]+/g, '. ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

export function speakUzbek(text: string) {
  const clear = uzCyrillic(voiceUzbek(text)).replace(/жўк/g, 'жок').replace(/жук/g, 'жок');
  const tuned = clear
    .replace(/ёрдам/gi, 'яр-дам')
    .replace(/йордам/gi, 'яр-дам')
    .replace(/сизга/gi, 'сиз-га')
    .replace(/нима/gi, 'нийма')
    .replace(/бера/g, 'бэра');
  return tuned
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => {
      const words = sentence.replace(/[.!?]/g, '').split(/\s+/).map((word) => word.replace(/,/g, '')).filter(Boolean);
      return words.length ? `${words.join(', ')}.` : sentence;
    })
    .join(' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

export function isWake(text: string) {
  const folded = text
    .trim()
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/й/g, 'и')
    .replace(/ю/g, 'у')
    .replace(/[^a-zа-я]/g, '');
  return /yordam|jordam|ердам|урдам|иордам|yardam|salom|salam|салом|салам|assalom|ассалом|aleykum|alaykum|алейкум|алайкум/.test(folded);
}

export function wakeTalk(desk: Desk) {
  const stock = stockReport(desk, 'uz').split('\n')[0];
  const sales = salesReport(desk, 'uz').split('\n')[0];
  const debt = debtReport(desk, 'uz').split('\n')[0];
  return ferghana(`Assalomu alaykum, sizga nima yordam bera olaman? ${stock} ${sales} ${debt}`);
}

// Names come from the caller later. Keep both slots empty until then.
const cementTypeNames: [string, string] = ['', ''];

function buyerName(desk: Desk, row: Record<string, any>) {
  const buyers = new Map(desk.buyers.map((item) => [Number(item.id), String(item.name)]));
  return String(row.buyer_name || row.name || buyers.get(Number(row.buyer_id)) || 'xaridor');
}

function productName(desk: Desk, row: Record<string, any>) {
  const products = new Map(desk.products.map((item) => [Number(item.id), String(item.name)]));
  return String(row.product_name || row.name || products.get(Number(row.product_id)) || 'tovar');
}

function isReturn(row: Record<string, any>) {
  const qty = Number(row.qty_ton ?? row.amount_ton ?? 0);
  const status = String(row.status || '').toLowerCase();
  const notes = String(row.notes || '').toLowerCase();
  return qty < 0 || status === 'returned' || status === 'return' || /qayt|возврат|return|minus/.test(notes);
}

function returnsReport(desk: Desk) {
  const rows = desk.sales.filter((row) => row.status !== 'cancelled' && isReturn(row));
  if (!rows.length) return 'Qaytgan tovar yo\'q. Minus savdo ham yo\'q.';
  const lines = rows.slice(0, 8).map((row) => {
    const qty = Math.abs(Number(row.qty_ton) || 0);
    return `${productName(desk, row)} dan ${tons(qty)} tonna qaytgan. Xaridor: ${buyerName(desk, row)}. Bu minus.`;
  });
  const sumTon = rows.reduce((total, row) => total + Math.abs(Number(row.qty_ton) || 0), 0);
  return [`Qaytgan tovar, jami ${tons(sumTon)} tonna:`, ...lines].join('\n');
}

function missingReport(desk: Desk) {
  const short = desk.stock.filter((row) => {
    const ton = Number(row.stock_ton || 0);
    const min = Number(row.min_stock_ton || row.min_ton || 0);
    return ton <= 0 || (min > 0 && ton < min);
  });
  const odd = desk.stock.filter((row) => {
    const factor = Number(row.conversion_factor || 0);
    if (!factor) return false;
    const expect = Number(row.stock_ton || 0) * factor;
    return Math.abs(expect - Number(row.stock_pcs || 0)) > 1;
  });
  const lines = [
    ...short.map((row) => `${productName(desk, row)} yetishmayapti. Omborda ${tons(row.stock_ton)} tonna bor.`),
    ...odd.map((row) => `${productName(desk, row)} da tonna va dona mos kelmayapti. Tonna ${tons(row.stock_ton)}, dona ${Number(row.stock_pcs || 0).toFixed(0)}.`),
  ];
  return lines.length ? `Nima yetishmayapti:\n${lines.join('\n')}` : 'Hozir yetishmayotgan tovar yo\'q. Tonna va dona ham mos.';
}

function salesHistory(desk: Desk) {
  const rows = desk.sales.filter((row) => row.status !== 'cancelled' && !isReturn(row)).slice(0, 8);
  if (!rows.length) return 'Savdo tarixi yo\'q.';
  const lines = rows.map((row) => {
    const mark = row.debt_id ? 'to\'lanmadi' : 'to\'landi';
    const day = dayKey(row.doc_date);
    return `${day}: ${productName(desk, row)} dan ${tons(row.qty_ton)} tonna. Xaridor: ${buyerName(desk, row)}. ${money(row.total_amount)} so'm, ${mark}.`;
  });
  return `Savdo tarixi:\n${lines.join('\n')}`;
}

function debtDetails(desk: Desk) {
  const rows = [...desk.overdue, ...desk.soon.filter((row) => !desk.overdue.some((item) => item.id === row.id))];
  if (!rows.length) return 'Qarz tafsiloti yo\'q. Ochiq qarz ham yo\'q.';
  const lines = rows.slice(0, 8).map((row) => {
    const when = row.due_at ? dayKey(row.due_at) : 'muddat yo\'q';
    const late = desk.overdue.some((item) => item.id === row.id) ? 'muddati o\'tgan' : 'muddati yaqin';
    return `${buyerName(desk, row)}: ${tons(row.amount_ton || row.remaining_ton)} tonna, ${money(row.amount_money || row.remaining_money)} so'm. ${late}. Muddat: ${when}.`;
  });
  return `Qarz tafsiloti, ${rows.length} ta:\n${lines.join('\n')}`;
}

function warehouseStatus(desk: Desk) {
  return [stockReport(desk, 'uz'), missingReport(desk), returnsReport(desk)].join('\n\n');
}

function whoTookDebt(desk: Desk) {
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const row of [...desk.overdue, ...desk.soon, ...live(desk.sales).filter((item) => item.debt_id)]) {
    const name = buyerName(desk, row);
    if (seen.has(name)) continue;
    seen.add(name);
    const ton = row.amount_ton || row.remaining_ton || row.qty_ton;
    const pay = row.amount_money || row.remaining_money || row.total_amount;
    lines.push(`${name}: ${tons(ton)} tonna, ${money(pay)} so'm, to'lanmadi`);
    if (lines.length >= 8) break;
  }
  return lines.length ? `Qarz olganlar:\n${lines.join('\n')}` : 'Qarz olgan odam yo\'q.';
}

function whoDidWhat(desk: Desk) {
  const lines = live(desk.sales).slice(0, 8).map((row) => {
    const mark = row.debt_id ? 'to\'lanmadi' : 'to\'landi';
    return `${buyerName(desk, row)} ${productName(desk, row)} dan ${tons(row.qty_ton)} tonna olgan. ${money(row.total_amount)} so'm, ${mark}.`;
  });
  return lines.length ? `Kim nima qilgan:\n${lines.join('\n')}` : 'Hali hech kim hech narsa qilmagan.';
}

function incomingNotices(desk: Desk) {
  const soonIds = new Set(desk.overdue.map((row) => row.id));
  const rows = [
    ...desk.overdue.map((row) => ({ row, kind: 'muddati o\'tgan' })),
    ...desk.soon.filter((row) => !soonIds.has(row.id)).map((row) => ({ row, kind: 'muddati yaqin' })),
  ];
  const lines = rows.slice(0, 8).map(({ row, kind }) => `${buyerName(desk, row)}ning qarzi ${kind}: ${tons(row.amount_ton || row.remaining_ton)} tonna, ${money(row.amount_money || row.remaining_money)} so'm`);
  const saleNotes = (desk.saleNotices || []).slice(0, 8).map((line) => `Bossga xabar: ${line}`);
  const all = [...lines, ...saleNotes];
  return all.length ? all.slice(0, 3).join('. ') + '.' : 'Kelgan xabar yo\'q.';
}

function bossSaleReport(desk: Desk) {
  const admins = (desk.admins || []).filter((row) => row.is_active);
  const idle = (desk.admins || []).filter((row) => !row.is_active);
  const activeLine = admins.length
    ? `Faol admin: ${admins.map((row) => row.full_name).join(', ')}.`
    : 'Faol admin yo\'q.';
  const idleLine = idle.length ? `Hozir ishlamayapti: ${idle.map((row) => row.full_name).join(', ')}.` : '';
  const rows = desk.bossSales || [];
  const lines = rows.slice(0, 3).map((row) => {
    const ombor = row.warehouse_name ? String(row.warehouse_name) : 'ombor yozilmagan';
    const admin = row.admin_name || row.admin_label || 'sotgan odam yozilmagan';
    return `${tons(row.qty_ton)} tonna ${row.product_name || 'tovar'} ${ombor}dan chiqqan. Sotgan: ${admin}.`;
  });
  const body = lines.length ? lines.join(' ') : 'Boss omboridan yangi savdo yo\'q.';
  return [activeLine, idleLine, body].filter(Boolean).join('\n');
}

function cementNotice() {
  const [first, second] = cementTypeNames;
  const one = first || 'birinchi sement, nomi keyin';
  const two = second || 'ikkinchi sement, nomi keyin';
  return `Ikki xil sement bor. Birinchisi: ${one}. Ikkinchisi: ${two}. Nomlari hali yo'q. Hozir aralashtirmang.`;
}

function priceRule() {
  return 'Narxni faqat boss o\'zgartiradi. Hikmat ham, Azam ham narxni o\'zgartira olmaydi.';
}

function roleRules() {
  return [
    'Hisobot bossga, Hikmatga va Azamga ketadi.',
    'Hikmat va Azam yozadi: nima sotildi, qancha sotildi, qaysi ombordan chiqdi, kim qarz oldi va kim nima qildi. Operator ishini ham shular qiladi.',
    'Narxni faqat boss o\'zgartiradi. Hikmat va Azam narxni o\'zgartirmaydi.',
  ].join('\n');
}

function soldFromWhere(desk: Desk) {
  const known = (desk.bossSales || []).slice(0, 3);
  if (known.length) {
    return known.map((row) => `${tons(row.qty_ton)} tonna ${row.product_name || 'tovar'} ${row.warehouse_name || 'Asosiy ombor'}dan chiqqan. Xaridor yozuvi savdo qatorida.`).join(' ');
  }
  const lines = live(desk.sales).slice(0, 3).map((row) => {
    return `${productName(desk, row)} dan ${tons(row.qty_ton)} tonna sotilgan. Xaridor ${buyerName(desk, row)}.`;
  });
  return lines.length ? lines.join(' ') : 'Hozir savdo yo\'q.';
}

// Hisobot goes to the boss, Hikmat, and Azam.
// The bot also covers returns, shortages, stock, sales history, debts, notices, and admins.
export function answer(desk: Desk, question: string) {
  const said = answerRaw(desk, question);
  if (said.startsWith('Bu haqda')) return ferghana(said);
  if (language(question) === 'ru' && !isWake(question)) return said;
  return ferghana(said);
}

function answerRaw(desk: Desk, question: string) {
  const text = question.toLowerCase();
  if (isWake(text)) return wakeTalk(desk);
  const duty = /hisobot|ҳисобот|отч|qoldiq|қолдиқ|ombor|омбор|sklad|склад|остат|sotuv|сотув|savdo|савдо|продаж|qarz|қарз|долг|займ|xabar|хабар|уведом|eslatma|эслатма|bildirish|admin|админ|hikmat|ҳикмат|azam|азам|operator|оператор|rol|роль|narx|нарх|baho|баҳо|цена|qayt|қайт|возврат|yetish|етиш|tarix|тарих|qayerdan|қаердан|ombordan|омбордан|nima qildi|нима қилди|kim nima|ким нима/;
  if (!duty.test(text)) return 'Bu haqda malumotim yo\'q.';
  const lang = language(text);
  if (/(narx|нарх|baho|баҳо|цена).*(o['’‘]?zgart|ўзгарт|измен)|(o['’‘]?zgart|ўзгарт|измен).*(narx|нарх|baho|баҳо|цена)/.test(text)) return priceRule();
  if (/sement|семент|cement|цемент/.test(text)) return cementNotice();
  if (/qayt|қайт|возврат|minus|минус|refund/.test(text)) return returnsReport(desk);
  if (/yetish|етиш|kam|кам|missing|нехват|qisqa|қисқа/.test(text)) return missingReport(desk);
  if (isTodayReport(text)) return todayBrief(desk, lang);
  if (/hisobot|ҳисобот|отч[её]т|отчет|hamma|ҳамма|barchasi/.test(text)) {
    const extra = lang === 'uz' ? `\n${missingReport(desk)}\n${returnsReport(desk)}\n${bossSaleReport(desk)}` : '';
    return `${dayReport(desk, lang)}${extra}`;
  }
  if (/qoldiq|қолдиқ|ombor|омбор|sklad|склад|остат/.test(text)) return warehouseStatus(desk);
  if (/tarix|тарих|истори/.test(text)) return `${salesHistory(desk)}\n\n${bossSaleReport(desk)}`;
  if (/qayerdan|қаердан|nechadan|нечадан|qaysi ombor|қайси омбор|ombordan|омбордан|sotuv|сотув|savdo|савдо|продаж/.test(text)) {
    return `${salesHistory(desk)}\n\n${soldFromWhere(desk)}\n\n${bossSaleReport(desk)}`;
  }
  if (/hikmat|ҳикмат|azam|азам|admin|админ|operator|оператор|rol|роль/.test(text)) return `${roleRules()}\n\n${bossSaleReport(desk)}`;
  if (/nima qildi|нима қилди|kim nima|ким нима|кто что/.test(text)) return whoDidWhat(desk);
  if (/qarz|қарз|долг|займ/.test(text)) return `${debtDetails(desk)}\n\n${whoTookDebt(desk)}`;
  if (/xabar|хабар|уведом|notification|eslatma|эслатма|bildirish/.test(text)) return incomingNotices(desk);
  if (/tovar|товар|pul|пул/.test(text)) return warehouseStatus(desk);
  return 'Bu haqda malumotim yo\'q.';
}

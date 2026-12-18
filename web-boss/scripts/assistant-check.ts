// Phrase check for Ёрдамчи, from web-boss:
// npx esbuild scripts/assistant-check.ts --bundle --platform=node --jsx=automatic --define:import.meta.env={} --outfile=/tmp/assistant-check.cjs && node /tmp/assistant-check.cjs
// Uses a small fake desk; nothing touches the API or the database.
import { Intent, ask, hints, intentOf, language, normalize, parseReceipt, parseSale, say, spokenUzbek } from '../src/assistant';
import type { Desk } from '../src/api';

const desk = {
  boss: true,
  stock: [
    { product_id: 1, name: 'Цемент М400', stock_ton: 18.5, min_stock_ton: 5 },
    { product_id: 2, name: 'Цемент М500', stock_ton: 2, min_stock_ton: 5 },
  ],
  products: [
    { id: 1, name: 'Цемент М400', sku: 'CEM-M400', conversion_factor: 20 },
    { id: 2, name: 'Цемент М500', sku: 'CEM-M500', conversion_factor: 20 },
  ],
  buyers: [{ id: 7, name: 'Рустам' }, { id: 8, name: 'ИП Иванов' }],
  suppliers: [{ id: 3, name: 'Завод Навои' }],
  sales: [{ product_id: 1, unit_price_ton: 1100000, status: 'posted' }],
  receipts: [], overdue: [], soon: [], openDebts: [], loaders: [], productivity: [],
  bossSales: [], admins: [], saleNotices: [], debtNotices: [], alerts: [], notices: [], costs: [],
} as unknown as Desk;

function draftMatch(got: unknown, expected: Record<string, unknown>) {
  if (!got || typeof got !== 'object' || !('draft' in got)) return false;
  const draft = (got as { draft: Record<string, unknown> }).draft;
  return Object.entries(expected).every(([k, v]) => draft[k] === v);
}

const saleCases: [string, unknown][] = [
  ['продал десять мешков Рустаму в долг', 'askBrand'],
  ['продал 10 мешков М400 Рустаму в долг', { kind: 'sale', productId: 1, bags: 10, party: 'Рустам', credit: true, partyKnown: true }],
  ['продал 25 мешков М500 Иванову, оплатил наличными', { kind: 'sale', productId: 2, bags: 25, party: 'ИП Иванов', credit: false, partyKnown: true }],
  ['отгрузил 2 тонны М400 Ахмаду по 56000', { kind: 'sale', productId: 1, bags: 40, party: 'Ахмад', priceBag: 56000, credit: null, partyKnown: false }],
  ['Rustamga 10 qop M400 qarzga sotdim', { kind: 'sale', productId: 1, bags: 10, party: 'Рустам', credit: true, partyKnown: true }],
  ['Анварга ўн беш қоп М500 сотдим, пулини берди', { kind: 'sale', productId: 2, bags: 15, party: 'Анвар', credit: false, partyKnown: false }],
  ['сколько мешков М400', null],
];

let failed = 0;
for (const [text, expected] of saleCases) {
  const got = parseSale(desk, text, language(text, 'ru'));
  const ok = expected === null
    ? got === null
    : typeof expected === 'string'
      ? got === expected
      : draftMatch(got, expected as Record<string, unknown>);
  if (!ok) failed += 1;
  console.log(`${ok ? 'OK  ' : 'FAIL'} sale ${text} -> ${JSON.stringify(got)}`);
}

const receiptCases: [string, unknown][] = [
  ['пришло 100 мешков М400 от Завод Навои', { kind: 'receipt', productId: 1, bags: 100, party: 'Завод Навои', partyKnown: true }],
  ['пришло сто мешков М400 от завода', { kind: 'receipt', productId: 1, bags: 100, party: 'Завод Навои', partyKnown: true }],
  ['keldi 50 qop M500 Navoi zavodidan', { kind: 'receipt', productId: 2, bags: 50, party: 'Завод Навои', partyKnown: true }],
  ['Что привезли последним?', null],
  ['охирги кирим', null],
];
for (const [text, expected] of receiptCases) {
  const got = parseReceipt(desk, text, language(text, 'ru'));
  const ok = expected === null
    ? got === null
    : draftMatch(got, expected as Record<string, unknown>);
  if (!ok) failed += 1;
  console.log(`${ok ? 'OK  ' : 'FAIL'} receipt ${text} -> ${JSON.stringify(got)}`);
}

const langs: [string, string][] = [
  ['Сколько цемента осталось?', 'ru'],
  ['Omborda qancha sement bor?', 'uz'],
  ['Бугун нечта қоп сотилди?', 'uz'],
  ['Бугун нечта коп сотилди?', 'uz'],
  ['Кто должен больше всех?', 'ru'],
];
for (const [text, expected] of langs) {
  const got = language(text, 'ru');
  if (got !== expected) failed += 1;
  console.log(`${got === expected ? 'OK  ' : 'FAIL'} lang ${text} -> ${got} (${normalize(text)})`);
}
const routes: [string, RegExp][] = [
  ['Сколько цемента осталось?', /^Остаток на складе: 410 мешк\./],
  ['sement qancha qoldi', /^Омборда ҳозир 410 қоп/],
  ['М500', /^Цемент М500: 40 мешк\./],
  ['Как погода в Ташкенте?', /^Я отвечаю только про склад/],
  ['Бугун об-ҳаво қандай?', /^Мен фақат омбор ҳақида/],
  ['Что продали сегодня?', /^Продаж за сегодня нет/],
  ['ассалому алайкум', /^Ассалому алайкум, сизга қандай ёрдам бера оламан\?/],
];
const seller = { desk, token: 't', boss: false, uiLang: 'ru' as const };

const glossary: [string, Intent, 'ru' | 'uz'][] = [
  ['Сколько цемента осталось?', 'stock', 'ru'],
  ['Сколько мешков М400 на складе?', 'stock', 'ru'],
  ['Какой остаток по М500?', 'stock', 'ru'],
  ['Что продали сегодня?', 'sales', 'ru'],
  ['Продажи за вчера', 'sales', 'ru'],
  ['Сколько продали за неделю?', 'sales', 'ru'],
  ['Кто должен больше всех?', 'debts', 'ru'],
  ['Сколько должен Рустам?', 'debts', 'ru'],
  ['Покажи просроченные долги', 'debts', 'ru'],
  ['Что привезли последним?', 'receipts', 'ru'],
  ['Отчёт за сегодня', 'report', 'ru'],
  ['Какая прибыль за месяц?', 'report', 'ru'],
  ['Выручка за вчера', 'report', 'ru'],
  ['Как работают грузчики?', 'loaders', 'ru'],
  ['На что обратить внимание?', 'hints', 'ru'],
  ['Продал десять мешков М400 Рустаму в долг', 'sale', 'ru'],
  ['Продал 25 мешков М500 Иванову, оплатил наличными', 'sale', 'ru'],
  ['Отгрузил 2 тонны М400 Ахмаду по 56000', 'sale', 'ru'],
  ['Пришло 100 мешков М400 от завода', 'receiptWrite', 'ru'],
  ['Что ты умеешь?', 'help', 'ru'],
  ['Какая погода завтра?', 'offTopic', 'ru'],
  ['Омборда қанча цемент қолди?', 'stock', 'uz'],
  ['М400 дан нечта қоп бор?', 'stock', 'uz'],
  ['М500 қолдиғи қанча?', 'stock', 'uz'],
  ['Бугун нима сотилди?', 'sales', 'uz'],
  ['Кечаги савдо', 'sales', 'uz'],
  ['Бир ҳафтада қанча сотдик?', 'sales', 'uz'],
  ['Ким кўп қарздор?', 'debts', 'uz'],
  ['Рустамнинг қарзи қанча?', 'debts', 'uz'],
  ['Муддати ўтган қарзлар', 'debts', 'uz'],
  ['Охирги кирим қанча келди?', 'receipts', 'uz'],
  ['Бугунги ҳисобот', 'report', 'uz'],
  ['Шу ойги фойда қанча?', 'report', 'uz'],
  ['Кечаги тушум', 'report', 'uz'],
  ['Юкчилар қанча ишлади?', 'loaders', 'uz'],
  ['Нимага эътибор беришим керак?', 'hints', 'uz'],
  ['Рустамга ўн қоп М400 қарзга сотдим', 'sale', 'uz'],
  ['Анварга 25 қоп М500 сотдим, пулини берди', 'sale', 'uz'],
  ['Аҳмадга 2 тонна М400 сотдим, нархи 56000', 'sale', 'uz'],
  ['Заводдан 50 қоп М400 келди', 'receiptWrite', 'uz'],
  ['Нималар қила оласан?', 'help', 'uz'],
  ['Эртага об-ҳаво қандай?', 'offTopic', 'uz'],
];
for (const [text, intent, lang] of glossary) {
  const got = intentOf(desk, text);
  const gotLang = language(text, lang === 'ru' ? 'uz' : 'ru');
  const ok = got === intent && gotLang === lang;
  if (!ok) failed += 1;
  console.log(`${ok ? 'OK  ' : 'FAIL'} glossary ${text} -> ${got}/${gotLang}`);
}

async function main() {
  for (const [text, expected] of routes) {
    const got = (await ask({ ...seller, boss: true }, text)).text;
    if (!expected.test(got)) failed += 1;
    console.log(`${expected.test(got) ? 'OK  ' : 'FAIL'} ask ${text} -> ${got.split('\n')[0]}`);
  }
  const denied = (await ask(seller, 'кто должен?')).text;
  if (denied !== 'Это видит только руководитель.') failed += 1;
  console.log(`${denied === 'Это видит только руководитель.' ? 'OK  ' : 'FAIL'} seller debts -> ${denied}`);

  const askSale = await ask({ ...seller, boss: true }, 'продал 10 мешков М400 Рустаму в долг');
  const askSaleOk = Boolean(askSale.draft && askSale.draft.kind === 'sale' && askSale.draft.bags === 10 && /Подтвердить|да/.test(askSale.text));
  if (!askSaleOk) failed += 1;
  console.log(`${askSaleOk ? 'OK  ' : 'FAIL'} ask sale draft -> ${askSale.text.split('\n')[0]}`);

  const askReceipt = await ask({ ...seller, boss: true }, 'пришло 40 мешков М400 от Завод Навои');
  const askReceiptOk = Boolean(askReceipt.draft && askReceipt.draft.kind === 'receipt' && askReceipt.draft.bags === 40);
  if (!askReceiptOk) failed += 1;
  console.log(`${askReceiptOk ? 'OK  ' : 'FAIL'} ask receipt draft -> ${askReceipt.text.split('\n')[0]}`);

  const sellerReceipt = (await ask(seller, 'пришло 40 мешков М400 от Завод Навои')).text;
  if (sellerReceipt !== 'Это видит только руководитель.') failed += 1;
  console.log(`${sellerReceipt === 'Это видит только руководитель.' ? 'OK  ' : 'FAIL'} seller receipt -> ${sellerReceipt}`);

  const russian = /[ыщ]|мешк|\bсум\b|долг|остат|продаж|сегодня/i;
  const uzMode = { desk, token: 't', boss: true, uiLang: 'uz' as const };
  for (const text of ['Қолдиқ', 'омборда қанча цемент қолди?', 'Бугунги савдо', 'Маслаҳат', 'М500', 'ўн қоп М400 Рустамга қарзга сотдим', 'Эртага об-ҳаво қандай?', 'салом']) {
    const reply = await ask(uzMode, text);
    const ok = reply.lang === 'uz' && !russian.test(reply.text.replace(/Цемент М\d+/g, ''));
    if (!ok) failed += 1;
    console.log(`${ok ? 'OK  ' : 'FAIL'} uz-mode ${text} -> ${reply.text.split('\n')[0]}`);
  }
  const sale = parseSale(desk, 'ўн қоп М400 Рустамга қарзга сотдим', 'uz');
  const saleOk = draftMatch(sale, { bags: 10, party: 'Рустам', credit: true, productId: 1 });
  if (!saleOk) failed += 1;
  console.log(`${saleOk ? 'OK  ' : 'FAIL'} uz sale -> ${JSON.stringify(sale)}`);

  const speech: [string, string][] = [
    ['Кассада 1 500 000 сўм бор.', 'Кассада бир миллион беш юз минг сўм бор.'],
    ['Омборда 410 қоп, яъни 20,5 тонна қолди.', 'Омборда тўрт юз ўн қоп, яъни йигирма бутун ўндан беш тонна қолди.'],
    ['Рустам 750 сўм қарздор, 20-декабрь, соат 18:00 гача тўлаши керак.', 'Рустам етти юз эллик сўм қарздор, йигирманчи декабрь, соат ўн саккиз гача тўлаши керак.'],
    ['М500: 40 қоп (2 т)', 'М беш юз: қирқ қоп икки тонна'],
  ];
  for (const [text, expected] of speech) {
    const got = spokenUzbek(text);
    if (got !== expected) failed += 1;
    console.log(`${got === expected ? 'OK  ' : 'FAIL'} speech ${got}`);
  }

  console.log(hints(desk, 'uz', true));
  console.log(say('uz', 'greet'));
  process.exit(failed ? 1 : 0);
}

void main();

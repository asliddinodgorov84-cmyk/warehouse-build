// Phrase check for Ёрдамчи, from web-boss:
// npx esbuild scripts/assistant-check.ts --bundle --platform=node --jsx=automatic --define:import.meta.env={} --outfile=/tmp/assistant-check.cjs && node /tmp/assistant-check.cjs
// Uses a small fake desk; nothing touches the API or the database.
import { Intent, ask, hints, intentOf, language, normalize, parseSale, say } from '../src/assistant';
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
  sales: [{ product_id: 1, unit_price_ton: 1100000, status: 'posted' }],
  receipts: [], overdue: [], soon: [], openDebts: [], loaders: [], productivity: [], suppliers: [],
  bossSales: [], admins: [], saleNotices: [], debtNotices: [], alerts: [], costs: [],
} as unknown as Desk;

const cases: [string, unknown][] = [
  ['продал десять мешков Рустаму в долг', { productId: 1, bags: 10, buyer: 'Рустам', credit: true }],
  ['продал 25 мешков М500 Иванову, оплатил наличными', { productId: 2, bags: 25, buyer: 'ИП Иванов', credit: false }],
  ['отгрузил 2 тонны М400 Ахмаду по 56000', { productId: 1, bags: 40, buyer: 'Ахмад', priceBag: 56000, credit: false }],
  ['Rustamga 10 qop M400 qarzga sotdim', { productId: 1, bags: 10, buyer: 'Рустам', credit: true }],
  ['Анварга ўн беш қоп М500 сотдим, пулини берди', { productId: 2, bags: 15, buyer: 'Анвар', credit: false }],
  ['сколько мешков М400', null],
];

let failed = 0;
for (const [text, expected] of cases) {
  const got = parseSale(desk, text, language(text, 'ru'));
  const ok = expected === null
    ? got === null
    : typeof got === 'object' && got !== null && Object.entries(expected as object).every(([k, v]) => (got as any)[k] === v);
  if (!ok) failed += 1;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${text} -> ${JSON.stringify(got)}`);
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
  ['ассалому алайкум', /^Ассалому алайкум! Мен Ёрдамчиман/],
];
const seller = { desk, token: 't', boss: false, uiLang: 'ru' as const };
for (const [text, expected] of routes) {
  const got = (await ask({ ...seller, boss: true }, text)).text;
  if (!expected.test(got)) failed += 1;
  console.log(`${expected.test(got) ? 'OK  ' : 'FAIL'} ask ${text} -> ${got.split('\n')[0]}`);
}
const denied = (await ask(seller, 'кто должен?')).text;
if (denied !== 'Это видит только руководитель.') failed += 1;
console.log(`${denied === 'Это видит только руководитель.' ? 'OK  ' : 'FAIL'} seller debts -> ${denied}`);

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
  ['Продал десять мешков Рустаму в долг', 'sale', 'ru'],
  ['Продал 25 мешков М500 Иванову, оплатил наличными', 'sale', 'ru'],
  ['Отгрузил 2 тонны М400 Ахмаду по 56000', 'sale', 'ru'],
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
  ['Рустамга ўн қоп қарзга сотдим', 'sale', 'uz'],
  ['Анварга 25 қоп М500 сотдим, пулини берди', 'sale', 'uz'],
  ['Аҳмадга 2 тонна М400 сотдим, нархи 56000', 'sale', 'uz'],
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

console.log(hints(desk, 'uz', true));
console.log(say('uz', 'greet'));
process.exit(failed ? 1 : 0);

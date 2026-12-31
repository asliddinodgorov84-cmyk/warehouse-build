// Tajik check, from web-boss:
// npx esbuild scripts/tajik-check.ts --bundle --platform=node --jsx=automatic --define:import.meta.env={} --outfile=/tmp/tajik-check.cjs && node /tmp/tajik-check.cjs
import { Intent, ask, intentOf, language, parseReceipt, parseSale, say } from '../src/assistant';
import { tajikNo, tajikPayment, tajikPhrases, tajikYes } from '../src/assistantTajik';
import type { Desk } from '../src/api';
import { allKeys, translate } from '../src/i18n';
import { tajikError, tajikNotice, tg } from '../src/tajik';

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
  buyers: [{ id: 7, name: 'Рустам' }, { id: 8, name: 'Ҷамшед' }],
  suppliers: [{ id: 3, name: 'Завод Навои' }],
  sales: [], receipts: [], overdue: [], soon: [], openDebts: [], loaders: [], productivity: [],
  bossSales: [], admins: [], saleNotices: [], debtNotices: [], alerts: [], notices: [], costs: [],
} as unknown as Desk;

let failed = 0;
function check(ok: boolean, label: string, got?: unknown) {
  if (!ok) failed += 1;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label}${ok ? '' : ` -> ${JSON.stringify(got)}`}`);
}

const holes = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join();
// Tajik does not use ы or щ; Russian words must not leak.
const russian = /[ыщ]|мешк|долг|остат|продаж|сегодня|отч[её]т/i;

for (const key of allKeys) {
  const text = tg[key] ?? '';
  if (!text || holes(text) !== holes(translate('ru', key)) || russian.test(text)) check(false, `ui ${key}`, text);
}
for (const [key, text] of Object.entries(tajikPhrases)) {
  // «salesPaid» exists only in Tajik: Russian and Uzbek say the paid sum inside «salesHead».
  const ru = key === 'salesPaid' ? '{credit},{paid}' : holes(say('ru', key as keyof typeof tajikPhrases, Object.fromEntries((text.match(/\w+(?=\})/g) ?? []).map((n) => [n, `{${n}}`]))));
  if (!text || holes(text) !== ru || russian.test(text)) {
    check(false, `phrase ${key}`, text);
  }
}
const saved = tg.brand;
delete tg.brand;
check(translate('tg', 'brand') === 'Склад', 'missing key falls back to Russian');
tg.brand = saved;

const intents: [string, Intent][] = [
  [tg.tapToday!, 'report'], [tg.tapStock!, 'stock'], [tg.tapSales!, 'sales'], [tg.tapDebts!, 'debts'],
  [tg.tapReport!, 'report'], [tg.tapLoaders!, 'loaders'], [tg.tapHints!, 'hints'],
  ['Дар анбор чанд халта семент монд?', 'stock'],
  ['бакияи анбор', 'stock'],
  ['Дар як ҳафта чанд фурӯхтем?', 'sales'],
  ['фуруши дируз', 'sales'],
  ['Кӣ қарздор аст?', 'debts'],
  ['Охирин бор чӣ оварданд?', 'receipts'],
  ['Фоидаи ин моҳ чанд?', 'report'],
  ['Ба чӣ диққат додан лозим?', 'hints'],
  ['Ту чӣ кор карда метавонӣ?', 'help'],
  ['Ассалому алайкум, Ёрдамчӣ!', 'greet'],
  ['Пагоҳ ҳаво чӣ хел мешавад?', 'offTopic'],
  ['ба Рустам 10 халта М400 насия фурӯхтам', 'sale'],
  ['аз завод 100 халта М400 омад', 'receiptWrite'],
  ['Сколько цемента осталось?', 'stock'],
];
for (const [text, want] of intents) {
  const got = intentOf(desk, text, 'tg');
  check(got === want, `intent ${text}`, got);
}

const drafts: [string, unknown][] = [
  ['ба Рустам 10 халта М400 насия фурӯхтам', { bags: 10, party: 'Рустам', credit: true, productId: 1 }],
  ['ба чамшед бисту панҷ халта сементи М500 фурӯхтам, пулашро дод', { bags: 25, party: 'Ҷамшед', credit: false, productId: 2 }],
  ['2 тонна М400 ба Фарҳод фурӯхтем, нархи 55000', { bags: 40, party: 'Фарҳод', priceBag: 55000, credit: null, partyKnown: false }],
  ['Ба Ҷӯра 5 халта М400 аз 56 000 сумӣ фурӯхтам', { bags: 5, party: 'Ҷӯра', priceBag: 56000 }],
  ['10 халта ба Рустам фурӯхтам', 'askBrand'],
  ['10 халта М400 фурӯхтам', 'askParty'],
  ['ба Рустам М400 фурӯхтам', 'noQty'],
  ['продал 10 мешков М400 Ахмаду в долг', { party: 'Ахмад', credit: true }],
];
const receipts: [string, unknown][] = [
  ['аз завод 100 халта М400 омад', { kind: 'receipt', bags: 100, party: 'Завод Навои' }],
  ['сад халта М500 аз Бобочон гирифтам', { bags: 100, party: 'Бобочон', productId: 2 }],
];
for (const [list, parse] of [[drafts, parseSale], [receipts, parseReceipt]] as const) {
  for (const [text, want] of list) {
    const got = parse(desk, text, 'tg') as any;
    const ok = typeof want === 'string' ? got === want : Object.entries(want as object).every(([k, v]) => got?.draft?.[k] === v);
    check(ok, `draft ${text}`, got);
  }
}

check(tajikYes('Ҳа') && tajikYes('Бале!') && tajikNo('Не') && tajikNo('бекор кун'), 'yes/no');
check(tajikPayment('пардохт') === false && tajikPayment('ба насия') === true && tajikPayment('пардохт накард') === true, 'payment');
check(language('what', 'tg') === 'tg' && language('Сколько?', 'uz') === 'ru', 'reply language');
check(tajikError('недостаточно остатка: есть 2.000 т') === 'Боқимонда кам аст: 2.000 тонна ҳаст', 'error', tajikError('недостаточно остатка: есть 2.000 т'));
check(tajikError('something new') === 'something new', 'unknown error kept');
check(tajikNotice('Отчёт за 29.12.2026.\nВ кассе 500 сум.') === 'Ҳисобот барои 29.12.2026.\nДар хазина 500 сум.', 'notice');

async function main() {
  const ctx = { desk, token: 't', boss: true, uiLang: 'tg' as const };
  const cases: [string, RegExp][] = [
    ['Бақия', /^Боқимонда дар анбор: 410 халта/],
    ['фуруши имрӯз чӣ қадар аст?', /^Фурӯши имрӯз: чизе/],
    ['Сколько продали вчера?', /^Фурӯши дирӯз/],
    ['Сколько Мохир осталось?', /^Маркаи «Мохир» дар анбор нест/],
    ['фуруши дируз', /^Фурӯши дирӯз: чизе/],
    ['Фурӯши ҳамин ҳафта', /^Фурӯши ҳафт рӯзи охир: чизе/],
    ['Сколько цемента осталось?', /^Боқимонда дар анбор/],
    [tajikPhrases.saleNoQty.match(/«(.+)»/)![1], /«Тасдиқ»/],
    [tajikPhrases.receiptNoQty.match(/«(.+)»/)![1], /«Тасдиқ»/],
  ];
  for (const [text, want] of cases) {
    const reply = await ask(ctx, text);
    check(reply.lang === 'tg' && want.test(reply.text), `ask ${text}`, reply.text);
  }
  const back = await ask(ctx, 'Бақия', 'ru');
  check(back.lang === 'ru' && back.text.startsWith('Остаток'), 'switch back to Russian', back.text);
  process.exit(failed ? 1 : 0);
}
void main();

// Хуаксин and Мохир in every language, from web-boss:
// npx esbuild scripts/makers-check.ts --bundle --platform=node --jsx=automatic --define:import.meta.env={} --outfile=/tmp/makers-check.cjs && node /tmp/makers-check.cjs
import { ask, intentOf, language, normalize, parseReceipt, parseSale } from '../src/assistant';
import { makerOf } from '../src/cementMakers';
import type { Desk } from '../src/api';
import type { Lang } from '../src/i18n';

function deskWith(names: string[], buyers = ['Рустам', 'Тоҳир']) {
  const stock = names.map((name, i) => ({ product_id: i + 1, name, stock_ton: 10, min_stock_ton: 1 }));
  return {
    boss: true, stock, products: stock.map((row) => ({ id: row.product_id, name: row.name, conversion_factor: 20 })),
    buyers: buyers.map((name, i) => ({ id: i + 50, name })), suppliers: [{ id: 3, name: 'Завод Навои' }],
    sales: [], receipts: [], overdue: [], soon: [], openDebts: [], loaders: [], productivity: [],
    bossSales: [], admins: [], saleNotices: [], debtNotices: [], alerts: [], notices: [], costs: [],
  } as unknown as Desk;
}

let failed = 0;
function check(ok: boolean, label: string, got?: unknown) {
  if (!ok) failed += 1;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label}${ok ? '' : ` -> ${JSON.stringify(got)}`}`);
}

for (const word of ['Huaxin', 'Huaksin', 'huaxing', 'Xuaksin', 'Khuaksin', 'Хуаксин', 'хуахин', 'Хуасин', 'Хуаксын', 'Хуакисн', 'Гуаксин', 'Хуаксина', 'Хуаксинро']) {
  check(makerOf(normalize(word)) === 'ъхуаксин', `spelling ${word}`, makerOf(normalize(word)));
}
for (const word of ['Mohir', 'Moxir', 'Mokhir', 'Мохир', 'Моҳир', 'Махир', 'Мухир', 'Мохр', 'Моихр', 'Мохирр', 'Мохира', 'Моҳирро', 'Mohirdan']) {
  check(makerOf(normalize(word)) === 'ъмохир', `spelling ${word}`, makerOf(normalize(word)));
}
for (const word of ['моҳи', 'моҳ', 'моҳро', 'мӯҳр', 'меҳр', 'Тоҳир', 'Зоҳир', 'мешков', 'мизоҷ', 'Хусейн', 'Ҳасан', 'халта', 'насия', 'Мохирга', 'Мохиру', 'муштарӣ', 'март', 'мир', 'Моҳирона']) {
  check(makerOf(normalize(word)) === undefined, `other word ${word}`, makerOf(normalize(word)));
}

const both = deskWith(['Хуаксин', 'Мохир', 'Цемент М400']);
const latin = deskWith(['Huaxin М400', 'Mohir M400', 'Mohir M500']);
type Want = Record<string, unknown> | string;
const cases: [Desk, Lang, 'sale' | 'receipt', string, Want][] = [
  [both, 'tg', 'sale', 'ба Рустам 10 халта Мохир насия фурӯхтам', { productId: 2, bags: 10, party: 'Рустам', credit: true }],
  [both, 'tg', 'sale', 'ба Рустам 10 халта Mohir насия фурухтам', { productId: 2, party: 'Рустам' }],
  [both, 'tg', 'sale', 'Ба Фарҳод бист халта Huaksin фурӯхтам, пулашро дод', { productId: 1, bags: 20, party: 'Фарҳод', credit: false }],
  [both, 'tg', 'sale', '10 халта Моҳирро ба Тоҳир фурӯхтам', { productId: 2, party: 'Тоҳир' }],
  [both, 'tg', 'sale', '10 халта сементи Мохир фурӯхтам', 'askParty'],
  [deskWith(['Хуаксин', 'Мохир', 'Цемент М400'], ['Рустам']), 'tg', 'sale', 'ба Мохир 10 халта М400 насия фурӯхтам', { productId: 3, party: 'Мохир', partyKnown: false }],
  [both, 'tg', 'sale', 'ба Тоҳир 10 халта насия фурӯхтам', 'askBrand'],
  [both, 'tg', 'sale', 'ба Рустам 10 халта М400 ва 5 халта Мохир фурӯхтам', 'askBrand'],
  [both, 'tg', 'receipt', 'аз завод 100 халта Хуаксин омад', { productId: 1, bags: 100, party: 'Завод Навои' }],
  [both, 'tg', 'receipt', 'аз Хуаксин 100 халта М400 омад', { productId: 3, bags: 100, party: 'Хуаксин' }],
  [both, 'ru', 'sale', 'продал 10 мешков Мохира Рустаму в долг', { productId: 2, bags: 10, party: 'Рустам', credit: true }],
  [both, 'ru', 'sale', 'продал 10 мешков Хуаксин Ахмаду, оплатил', { productId: 1, party: 'Ахмад', credit: false }],
  [both, 'ru', 'sale', 'продал Мохиру 10 мешков М400', { productId: 3, bags: 10 }],
  [both, 'ru', 'sale', 'продал Тохиру 10 мешков в долг', 'askBrand'],
  [both, 'uz', 'sale', 'Rustamga 10 qop Mohir qarzga sotdim', { productId: 2, bags: 10, party: 'Рустам', credit: true }],
  [both, 'uz', 'sale', 'Рустамга 10 қоп Хуаксин сотдим', { productId: 1, party: 'Рустам' }],
  [both, 'uz', 'receipt', 'zavoddan 50 qop Huaxin keldi', { productId: 1, bags: 50, party: 'Завод Навои' }],
  [latin, 'tg', 'sale', 'ба Рустам 10 халта Мохир М500 фурӯхтам', { productId: 3, bags: 10, party: 'Рустам' }],
  [latin, 'tg', 'sale', 'ба Рустам 10 халта Хуаксин фурӯхтам', { productId: 1, bags: 10, party: 'Рустам' }],
  [latin, 'tg', 'sale', 'ба Рустам 10 халта Мохир фурӯхтам', 'askBrand'],
  [latin, 'ru', 'sale', 'продал 10 мешков Хуаксин М400 Рустаму', { productId: 1, bags: 10, party: 'Рустам' }],
  [deskWith(['Цемент М400']), 'tg', 'sale', 'ба Рустам 10 халта Мохир фурӯхтам', 'askBrand'],
];
for (const [desk, lang, kind, text, want] of cases) {
  const got = (kind === 'sale' ? parseSale : parseReceipt)(desk, text, lang) as any;
  const ok = typeof want === 'string' ? got === want : Object.entries(want).every(([key, value]) => got?.draft?.[key] === value);
  check(ok, `${lang} ${kind} ${text}`, got);
}

check(language('продал 10 мешков Моҳир', 'ru') === 'ru', 'brand does not switch the language');
check(language('Huaxin', 'ru') === 'ru' && language('Mohir', 'uz') === 'uz', 'bare brand keeps the interface language');
check(intentOf(both, 'Ҳисоботи моҳ', 'tg') === 'report', 'month is not a brand');

async function main() {
  const one = deskWith(['Цемент М400']);
  const say: [Desk, Lang, string, RegExp][] = [
    [both, 'tg', 'Мохир чанд халта монд?', /^Мохир: 200 халта/],
    [both, 'ru', 'Huaxin', /^Хуаксин: 200 мешк/],
    [both, 'uz', 'Моҳир қанча қолди?', /^Мохир: 200 қоп/],
    [latin, 'tg', 'Хуаксин чанд халта монд?', /^Huaxin М400: 200 халта/],
    [one, 'tg', 'ба Рустам 10 халта Мохир насия фурӯхтам', /^Маркаи «Мохир» дар анбор нест/],
    [one, 'ru', 'Сколько осталось Хуаксина?', /^Марки «Хуаксин» на складе нет/],
    [one, 'uz', 'Мохир қанча қолди?', /^«Мохир» маркаси омборда йўқ/],
  ];
  for (const [desk, uiLang, text, want] of say) {
    const reply = await ask({ desk, token: 't', boss: true, uiLang }, text);
    check(reply.lang === uiLang && want.test(reply.text) && !/ъ(мохир|хуаксин)/.test(reply.text), `ask ${uiLang} ${text}`, reply.text);
  }
  process.exit(failed ? 1 : 0);
}
void main();

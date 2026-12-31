// Tajik voice check, from web-boss:
// npx esbuild scripts/tajik-voice-check.ts --bundle --platform=node --jsx=automatic --define:import.meta.env={} --outfile=/tmp/tajik-voice-check.cjs && node /tmp/tajik-voice-check.cjs
import { tajikPhrases } from '../src/assistantTajik';
import type { Desk } from '../src/api';
import { ask, say } from '../src/assistant';
import { russianSpelling, spokenTajik, tajikLatin, tajikNumber, tajikPersian, tajikPublic } from '../src/tajikVoice';

let failed = 0;
function same(got: string, want: string) {
  if (got !== want) failed += 1;
  console.log(got === want ? `OK   ${want}` : `FAIL ${want}\n  -> ${got}`);
}

const numbers: [number, string][] = [
  [0, 'сифр'], [4, 'чор'], [18, 'ҳаждаҳ'], [25, 'бисту панҷ'], [30, 'сӣ'], [35, 'сию панҷ'], [58, 'панҷоҳу ҳашт'],
  [400, 'чорсад'], [1000, 'ҳазор'], [1250, 'ҳазору дусаду панҷоҳ'], [58000, 'панҷоҳу ҳашт ҳазор'],
  [1450000, 'як миллиону чорсаду панҷоҳ ҳазор'], [2000000000, 'ду миллиард'],
];
for (const [value, want] of numbers) same(tajikNumber(value), want);

const money = (1450000).toLocaleString('ru-RU');
const lines: [string, string][] = [
  ['Боқимонда дар анбор: 410 халта, 20,5 т.\nЦемент М400: 370 халта (18,5 т)', 'Боқимонда дар анбор: чорсаду даҳ халта, бисту ним тонна. Цемент эм чорсад: сесаду ҳафтод халта, ҳаждаҳу ним тонна'],
  [`Рустам — ${money} сум, мӯҳлати пардохт то 27.12, соати 04:10 (3 рӯз гузаштааст)`, 'Рустам, як миллиону чорсаду панҷоҳ ҳазор сум, мӯҳлати пардохт то бисту ҳафтуми декабр, соати чору даҳ дақиқа, се рӯз гузаштааст'],
  ['Ҳисоботи имрӯз, 30.12.', 'Ҳисоботи имрӯз, сиюми декабр.'],
  ['соати 18:00', 'соати ҳаждаҳ'],
  ['0,5 т', 'ним тонна'],
  ['1,25 т', 'як бутуну аз сад бисту панҷ тонна'],
  ['26,9 тонна', 'бисту шаш бутуну нӯҳ даҳяк тонна'],
  ['Мохир: боқимонда -3 халта', 'Мохир: боқимонда минус се халта'],
  ['«ба Рустам 10 халта М400 насия фурӯхтам»', 'ба Рустам даҳ халта эм чорсад насия фурӯхтам'],
];
for (const [text, want] of lines) same(spokenTajik(text), want);

for (const [key, phrase] of Object.entries(tajikPhrases)) {
  const spoken = spokenTajik(phrase.replace(/\{(date|due)\}/g, '27.12').replace(/\{late\}/g, '').replace(/\{\w+\}/g, '12'));
  if (/\d|[()«»—\n]|[,:.] ?[,.]/.test(spoken)) same(spoken, `${key}: no digits, brackets or doubled marks`);
}

const latin: [string, string][] = [
  ['Боқимонда: сесаду ҳафтод халта', 'boqimonda: sesadu haftod xalta'],
  ['Ҷамъ, маълум, яъне', 'jam’, ma’lum, ya’ne'],
  ['Фурӯши имрӯз ба маблағи як миллион', 'furoʻshi imroʻz ba mablagʻi yak million'],
  ['Ҳеҷ чиз, ёздаҳ, сию се, фоида, медиҳем, ояндаи ем', 'hej chiz, yozdah, siyu se, foida, medihem, oyandai yem'],
];
for (const [text, want] of latin) same(tajikLatin(text), want);
for (const [key, phrase] of Object.entries(tajikPhrases)) {
  const left = tajikLatin(spokenTajik(phrase)).match(/[^\x20-\x7eʻ’]/g);
  if (left) same(left.join(''), `${key}: only Latin letters`);
}

const persian: [string, string][] = [
  ['Ассалому алайкум', 'اسسالامو الایکوم'], ['се халта', 'سه خالتا'], ['анбор', 'انبار'], ['ӯ рӯз', 'او روز'], ['маълум, ҷамъ', 'مائلوم، jam'],
];
for (const [text, want] of persian.slice(0, 4)) same(tajikPersian(text), want);
for (const [key, phrase] of Object.entries(tajikPhrases)) {
  const left = tajikPersian(spokenTajik(phrase)).match(/[а-яёӣӯқғҳҷ]/g);
  if (left) same(left.join(''), `${key}: only Persian letters`);
}

same(russianSpelling('Ҷамшед қарз надорад, фурӯши рӯз, сӣ ғалла'), 'джамшед карз надорад, фуруши руз, си галла');

// ---------- what may go to the outside voice ----------

const today = new Date().toISOString();
const stock = [
  { product_id: 1, name: 'Цемент М400', stock_ton: 1250.5, min_stock_ton: 5 },
  { product_id: 2, name: 'Мохир (мешок 50 кг)', stock_ton: 2, min_stock_ton: 5 },
];
const desk = {
  boss: true, stock,
  products: stock.map((row) => ({ id: row.product_id, name: row.name, conversion_factor: 20 })),
  buyers: [{ id: 7, name: 'Рустам' }], suppliers: [{ id: 3, name: 'Завод Навои' }],
  sales: [{ product_id: 1, doc_date: today, qty_ton: 1.5, total_amount: 1650000, debt_id: 5, buyer_name: 'Рустам' }],
  receipts: [], overdue: [], soon: [], openDebts: [], loaders: [], productivity: [],
  bossSales: [], admins: [], saleNotices: [], debtNotices: [], alerts: [], notices: [], costs: [],
} as unknown as Desk;
// Answers show Tajik brand names, and each line is checked on its own.
const brands = [...stock.map((row) => row.name), 'Сементи М400', 'Мохир'];
const debt = { buyer_id: 7, buyer_name: 'Рустам', remain_money: 1650000, due_at: today, is_overdue: true, days_late: 3 };
const summary = { brands: [{ product_name: 'Цемент М400', qty_ton: 1.5, revenue: 1650000, paid: 0, credit: 1650000, sales_count: 1, profit: null, avg_cost_ton: null }] };

async function main() {
  const answers: [string, unknown[], boolean][] = [
    ['Боқимонда', [debt], true], ['Фурӯши имрӯз', [debt], true], ['Фурӯши дирӯз', [debt], true], ['Ҳисоботи моҳ', [debt], true],
    ['Ҳисоботи имрӯз', [], true], ['Кӣ қарздор аст?', [], true], ['Ту чӣ кор карда метавонӣ?', [], true],
    ['Ҳисоботи имрӯз', [debt], false], ['Кӣ қарздор аст?', [debt], false], ['Рустам чанд қарз дорад?', [debt], false],
    ['Рустам чанд қарз дорад?', [], false], ['ба Фарҳод 10 халта М400 насия фурӯхтам', [], false],
  ];
  for (const [question, debts, open] of answers) {
    globalThis.fetch = (async (url: string) => new Response(JSON.stringify({ data: String(url).includes('summary') ? summary : debts }))) as typeof fetch;
    const { text } = await ask({ desk, token: 't', boss: true, uiLang: 'tg' }, question);
    same(`${question} [${debts.length}] ${tajikPublic(text, brands)}`, `${question} [${debts.length}] ${open}`);
    if (tajikPublic(text, brands) !== open) console.log(text);
  }
  for (const [key, phrase] of Object.entries(tajikPhrases)) {
    if (!/\{(name|names|buyer|supplier)\}/.test(phrase)) continue;
    const text = say('tg', key as keyof typeof tajikPhrases, { name: 'Рустам', names: 'Рустам, Фарҳод', buyer: 'Рустам', supplier: 'Рустам' });
    same(`${key} with a person: ${tajikPublic(text, brands)}`, `${key} with a person: false`);
  }
  console.log(failed ? `${failed} failed` : 'all good');
  process.exit(failed ? 1 : 0);
}
void main();

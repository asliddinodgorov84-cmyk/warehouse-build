import type { Desk } from './api';
import { makerMarks, makerOf } from './cementMakers';

// Tajik layer over the existing Ёрдамчи rules. Input words are mapped onto the words
// those rules already know, so answers and drafts follow exactly the same logic.

export const tajikPhrases = {
  greet: 'Ассалому алайкум! Ман Ёрдамчӣ ҳастам. Дар бораи боқимонда, фурӯш, қарзҳо ё ҳисобот пурсед. Фурӯшро чунин нависед: «ба Рустам 10 халта М400 насия фурӯхтам». Воридотро чунин: «аз завод 100 халта М400 омад». Танҳо пас аз тасдиқи шумо сабт мекунам.',
  welcome: 'Ассалому алайкум! Ба шумо чӣ хизмат карда метавонам?',
  voiceMissing: 'Ҳоло овози тоҷикӣ дастрас нест, бинобар ин танҳо хаттӣ ҷавоб медиҳам.',
  geminiMissing: 'Калиди Gemini дар сервер гузошта нашудааст, бинобар ин Ёрдамчӣ мисли пештара кор мекунад.',
  todayTitle: 'Ҳисоботи имрӯз, {date}.',
  todaySold: 'Имрӯз {bags} халта семент, яъне {tons} тонна, фурӯхта шуд: ҳамагӣ {n} фурӯш ба маблағи {sum} сум.',
  todayNone: 'Имрӯз ҳоло чизе фурӯхта нашудааст.',
  todayCredit: 'Аз ин маблағ {sum} сум насия аст.',
  todayNoCredit: 'Имрӯз ба насия чизе фурӯхта нашуд.',
  todayCash: 'Имрӯз ба хазина {sum} сум ворид шуд.',
  todayStock: 'Дар анбор {bags} халта, яъне {tons} тонна семент боқӣ мондааст.',
  todayDebtors: 'Қарздорон:',
  todayDebtor: '{name}: {sum} сум қарз дорад ва ваъда додааст, ки то {due} пардохт мекунад{late}.',
  todayDebtorLate: ' (аз мӯҳлати пардохт {d} рӯз гузаштааст)',
  todayNoDebtors: 'Ҳеҷ кас қарздор нест.',
  todayMore: 'Боз {n} қарздори дигар ҳаст.',
  help: 'Ман метавонам:\n— боқимондаи сементро аз рӯи марка, бо халта ва тонна нишон диҳам;\n— дар бораи фурӯши рӯз, ҳафта ё моҳ маълумот диҳам;\n— қарзҳо ва мӯҳлати пардохти онҳоро нишон диҳам;\n— ҳисоботи даромад ва фоидаро омода кунам;\n— гӯям, ки ба чӣ диққат додан лозим аст;\n— аз матн ё овози шумо фурӯш ё воридотро омода кунам. Танҳо пас аз тасдиқи шумо сабт мекунам.',
  offTopic: 'Бубахшед, ман танҳо дар бораи анбор ҷавоб медиҳам: боқимонда, воридот, фурӯш, қарзҳо ва ҳисобот.',
  bossOnly: 'Инро танҳо роҳбар дида метавонад.',
  loading: 'Маълумоти анбор ҳоло омода мешавад, каме сабр кунед.',
  signedOut: 'Аввал ворид шавед, баъд аз рӯи маълумоти анбор ҷавоб медиҳам.',
  failed: 'Маълумотро гирифта натавонистам. Лутфан, баъдтар боз пурсед.',
  unit: 'халта',
  sum: 'сум',
  stockHead: 'Боқимонда дар анбор: {bags} халта, {tons} тонна.',
  stockLine: '{name}: {bags} халта, {tons} тонна',
  stockLow: ', аз ҳадди ақал камтар аст: бояд на камтар аз {min} халта бошад',
  stockEmpty: 'Дар анбор ҳоло ягон марка нест.',
  periodToday: 'имрӯз',
  periodYesterday: 'дирӯз',
  periodWeek: 'ҳафт рӯзи охир',
  periodMonth: 'ҳамин моҳ',
  salesHead: 'Фурӯши {period}: {bags} халта, {tons} тонна, ба маблағи {sum} сум, ҳамагӣ {n} фурӯш.',
  salesPaid: 'Аз ин маблағ {paid} сум пардохт шудааст, {credit} сум насия мондааст.',
  salesLine: '{name}: {bags} халта, {sum} сум',
  salesNone: 'Фурӯши {period}: чизе фурӯхта нашудааст.',
  debtsHead: 'Қарзҳои пардохтнашуда: {n}, ҳамагӣ {sum} сум. Аз онҳо мӯҳлати пардохти {late} насия гузаштааст.',
  debtLine: '{name} — {sum} сум, мӯҳлати пардохт то {due}',
  debtLate: ' (аз мӯҳлат {d} рӯз гузаштааст)',
  debtsNone: 'Қарзи пардохтнашуда нест.',
  debtPerson: '{name}: {sum} сум қарз дорад.',
  debtPersonNone: '{name} қарз надорад.',
  reportHead: 'Ҳисоботи {period}:\nДаромад: {revenue} сум, аз он пардохт шудааст {paid} сум, насия мондааст {credit} сум.\nФурӯхта шуд: {bags} халта, {tons} тонна, ҳамагӣ {n} фурӯш.\nФоида: {profit} сум.',
  reportBrand: '{name}: {bags} халта, даромад {revenue} сум, фоида {profit} сум',
  reportNoCost: 'Нархи хариди ин маркаҳо маълум нест: {names}. Аз ин рӯ фоидаи онҳо ҳисоб нашудааст.',
  reportWriteoff: 'Аз ҳисоб бароварда шуд: {bags} халта семент.',
  reportNone: 'Ҳисоботи {period}: чизе фурӯхта нашудааст.',
  receiptsHead: 'Воридоти охирин:',
  receiptLine: '{date}: {name}, {bags} халта, таъминкунанда {supplier}, нархи як халта {price} сум',
  receiptsNone: 'Ҳоло мол ворид нашудааст.',
  loadersHead: 'Кори боркашон дар ҳамин моҳ:',
  loaderLine: '{name}: {tons} тонна, музди кор {sum} сум',
  loadersNone: 'Дар ҳамин моҳ дар бораи кори боркашон маълумот нест.',
  hintsHead: 'Ба инҳо диққат диҳед:',
  hintLow: '{name}: ҳамагӣ {bags} халта мондааст, ҳадди ақал бояд {min} халта бошад.',
  hintNegative: 'Боқимондаи {name} манфӣ аст: {bags} халта. Воридотро санҷед ё сементро аз нав шуморед.',
  hintOverdue: 'Қарзҳое, ки мӯҳлати пардохташон гузаштааст: {n}, ҳамагӣ {sum} сум. Мӯҳлати {name} аз ҳама бештар гузаштааст: {d} рӯз.',
  hintOld: 'Қарзҳое, ки аз гирифтанашон беш аз сӣ рӯз гузаштааст: {n}.',
  hintNoCost: 'Нархи хариди ин маркаҳо маълум нест: {names}.',
  hintsNone: 'Ҳамааш ба тартиб аст: семент кофӣ аст, қарзе, ки мӯҳлаташ гузашта бошад, нест.',
  saleCheck: 'Фурӯшро санҷед, баъд тугмаи «Тасдиқ»-ро пахш кунед ё «ҳа» ё «бале» гӯед. Бе тасдиқи шумо чизе сабт намешавад.',
  saleNoQty: 'Миқдорро нафаҳмидам. Масалан, чунин нависед: «ба Рустам 10 халта М400 насия фурӯхтам».',
  saleNoBrand: 'Дар анбор ҳоло ягон маркаи семент нест. Аввал дар бахши «Боқимонда» маркаи семент илова кунед.',
  brandAbsent: 'Маркаи «{brand}» дар анбор нест. Аввал онро дар бахши «Боқимонда» илова кунед. Ҳоло дар анбор ҳаст: {names}.',
  saleAskBrand: 'Кадом марка? Дар анбор ҳаст: {names}.',
  saleAskParty: 'Ба кӣ фурӯхтед? Номи харидорро гӯед.',
  saleAmbiguousParty: 'Чанд номи монанд ёфтам: {names}. Кадоме аз онҳо?',
  saleNewParty: 'Харидор бо номи «{name}» дар рӯйхат нест. Агар тасдиқ кунед, ӯро ба рӯйхат илова мекунам. Дар варақа харидори дигарро низ интихоб кардан мумкин аст.',
  saleAskPay: 'Харидор пулро дод ё ба насия гирифт? Дар варақа интихоб кунед ё «пардохт шуд» ё «насия» гӯед.',
  saleSaved: 'Сабт шуд: {buyer}, {name}, {bags} халта ба маблағи {sum} сум — {pay}.',
  saleCancelled: 'Бекор карда шуд, чизе сабт нашуд.',
  receiptCheck: 'Воридотро санҷед, баъд тугмаи «Тасдиқ»-ро пахш кунед ё «ҳа» ё «бале» гӯед. Бе тасдиқи шумо чизе сабт намешавад.',
  receiptNoQty: 'Миқдорро нафаҳмидам. Масалан, чунин нависед: «аз завод 100 халта М400 омад».',
  receiptAskBrand: 'Кадом марка ворид шуд? Дар анбор ҳаст: {names}.',
  receiptAskParty: 'Мол аз кӣ омад? Номи таъминкунандаро гӯед.',
  receiptAmbiguousParty: 'Чанд таъминкунандаи монанд ёфтам: {names}. Кадоме аз онҳо?',
  receiptNewParty: 'Таъминкунанда бо номи «{name}» дар рӯйхат нест. Агар тасдиқ кунед, ӯро ба рӯйхат илова мекунам. Дар варақа таъминкунандаи дигарро низ интихоб кардан мумкин аст.',
  receiptSaved: 'Воридот сабт шуд: {supplier}, {name}, {bags} халта{price}.',
  receiptCancelled: 'Бекор карда шуд, чизе сабт нашуд.',
  paid: 'пардохт шуд',
  credit: 'насия',
};

/** Plain letters, so Tajik typed on a Russian keyboard is understood too. */
function fold(text: string) {
  return text.toLowerCase().replace(/ӣ/g, 'и').replace(/ӯ/g, 'у').replace(/қ/g, 'к').replace(/ғ/g, 'г')
    .replace(/ҳ/g, 'х').replace(/ҷ/g, 'ч').replace(/ё/g, 'е').replace(/[’‘ʻ`'ʼ]/g, 'ъ');
}

// Working text has one space around every word. «@a@» stands for a protected name.
const has = (text: string, source: string) => new RegExp(` (?:${source}) `).test(text);

function swap(text: string, source: string, to: string | ((found: string) => string)) {
  const pattern = new RegExp(` (${source})(?= )`, 'g');
  return text.replace(pattern, (_all, found: string) => ` ${typeof to === 'string' ? to : to(found)}`);
}

const W = '[а-я]*';

const numbers = new Map<string, number>();
const numberList = `як 1 ду 2 се 3 чор 4 чахор 4 панч 5 шаш 6 хафт 7 хашт 8 нух 9 дах 10
  ездах 11 дувоздах 12 сездах 13 чордах 14 понздах 15 шонздах 16 хабдах 17 хафдах 17 хаждах 18 нуздах 19
  бист 20 си 30 чил 40 панчох 50 шаст 60 хафтод 70 хаштод 80 навад 90
  сад 100 дусад 200 сесад 300 чорсад 400 панчсад 500 хазор 1000`.split(/\s+/);
for (let i = 0; i < numberList.length; i += 2) numbers.set(numberList[i], Number(numberList[i + 1]));

function numberOf(word: string | undefined) {
  if (!word) return undefined;
  const exact = numbers.get(word);
  if (exact) return { value: exact, more: false };
  const bare = word.replace(/(ю|ву|у|та|то)$/, '');
  const value = numbers.get(bare) ?? numbers.get(word.replace(/[ую]$/, ''));
  return value ? { value, more: /[ую]$/.test(word) } : undefined;
}

type Token = { raw: string; f: string };

/** «бисту панҷ халта» → «25 халта». A lone «як» counts only before a unit. */
function digitsFor(tokens: Token[]) {
  const out: Token[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    let item = numberOf(tokens[i].f);
    if (!item) { out.push(tokens[i]); continue; }
    let total = 0;
    let end = i;
    for (;;) {
      total = item.value === 1000 ? (total || 1) * 1000 : total + item.value;
      const step = tokens[end + 1]?.f === 'у' || tokens[end + 1]?.f === 'ву' ? 2 : 1;
      const next = numberOf(tokens[end + step]?.f);
      if (!next || !(item.more || step === 2 || next.value === 1000)) break;
      end += step;
      item = next;
    }
    if (total === 1 && !/^(халта|коп|тон[аы]?)/.test(tokens[end + 1]?.f ?? '')) out.push(tokens[i]);
    else out.push({ raw: String(total), f: String(total) });
    i = end;
  }
  return out;
}

const unpaid = `(?:пул${W}|пардохт|хакк${W}) на(?:кард|дод|шуд|пардохт|супорид)${W}|на(?:пардохт|супорид)${W}`;
const paidForm = `(?:пул${W} )?(?:нагд(?:ан|и|ина)?|пардохт(?:шуда|аш)?)(?: (?:кард|шуд|дод|супорид)${W})?`
  + `|пул${W} (?:дод|супорид|гирифт|овард)${W}|(?:бо )?(?:корт|карта|интикол)${W}`;
const creditForm = `(?:ба )?(?:карз|наси[яае]|нася|насия)${W}`;

const saleVerb = '[фп]урухт(?:ам|ем)';
const giveVerb = 'дод(?:ам|ем)|супорид(?:ам|ем)|фиристод(?:ам|ем)|бор кард(?:ам|ем)';
const receiptVerb = 'омад(?:анд)?|расид(?:анд)?|овард(?:ам|ем|анд)?|гирифт(?:ам|ем)|харид(?:ам|ем)|(?:кабул|ворид) кард(?:ам|ем)|ворид шуд(?:анд)?';
const askWord = 'чанд|чандта|чанто|ч[иа]ккадар|ч[иа]кадар|чи|чист|чиро|чихо|ки|кист|кихо|кай|кадом|кучо|чаро|чихел|чигуна';

/** Payment answer for an open draft. */
export function tajikPayment(input: string): boolean | null {
  const text = ` ${fold(input).replace(/[^а-я]+/g, ' ').trim()} `;
  if (has(text, `${unpaid}|${creditForm}`)) return true;
  if (has(text, `${paidForm}|дархол`)) return false;
  return null;
}

const short = (input: string) => fold(input).replace(/[^а-я]+/g, ' ').trim();

export const tajikYes = (input: string) =>
  /^(?:хаа?|бале|оре|албатта|хуб|майлаш|дуруст|тасдик(?: кун| кунед| мекунам)?|сабт (?:кун|кунед)|навис(?:ед)?)$/.test(short(input));

export const tajikNo = (input: string) =>
  /^(?:не|на|лозим не|лозим нест|даркор не|даркор нест|бекор(?: кун| кунед| шавад)?)$/.test(short(input));

const topics: [string, string][] = [
  [`(?:чи|чиро|чихо)(?: кор(?:ро)?)?(?: карда)? (?:метавон|медон|мекун)${W}|чи тавр (?:истифода|кор)${W}(?: кун${W})?`, 'что умеешь'],
  [`(?:кумак|ердам)(?: (?:кун|дех|дих|расон)${W})?`, 'что умеешь'],
  [`(?:ба чи )?(?:диккат|ахамият|эътибор|таваччух)${W}(?: (?:додан|дод|дих|кун)${W})*|маслихат${W}|машварат${W}|тавсия${W}|огох${W}`, 'подсказки'],
  ['дируз' + W, 'вчера'],
  [`(?:(?:хамин|ин|як) )?хафта${W}(?: охир${W})?|7 руз${W}(?: охир${W})?`, 'неделя'],
  ['(?:(?:хамин|ин|як) )?мох(?:и|она|онаи|ро)?|мохона' + W, 'месяц'],
  ['имруз' + W, 'сегодня'],
  [`карз${W}|наси[яае]${W}|нася${W}`, 'долг'],
  [`воридот${W}|таъ?минкунанда${W}|таъминотчи${W}|молрасон${W}|${receiptVerb}|омада${W}|оварда${W}|харида${W}|(?:кабул|ворид) шуда${W}`, 'приход'],
  [`фоида${W}|фойда${W}|суд|суди|судро`, 'прибыль'],
  [`даромад${W}|мадохил${W}`, 'выручка'],
  [`хисобот${W}|гузориш${W}|чамъ?баст${W}|хазина${W}|косса${W}`, 'отчет'],
  [`боркаш${W}|хаммол${W}|мардикор${W}|борбардор${W}`, 'грузчик'],
  [`фуруш${W}|[фп]урухт${W}|савдо${W}`, 'продажи'],
  [`бакия${W}|бокимонда${W}|анбор${W}|захира${W}|мавчуд${W}|боки(?:ят)?`, 'остаток'],
  [`[сц]имент${W}|[сц]емент${W}`, 'цемент'],
  [`халта${W}`, 'мешков'],
  ['чанд|чандта|чанто|ч[иа]кк?адар', 'сколько'],
];

const filler = new Set(`ба аз ва бо дар барои боз як ман мо ро шуд шуда кард кардааст кардаанд аст имруз холо хозир хамин ин
  мол моли бор бори дона адад сум суми сумро нарх нархи пул пулаш нав наве харидор харидори муштари муштарии мизоч мизочи
  таъминкунанда таъминкунандаи таминкунанда таминкунандаи ака ако акои акаи додар дертар баъдтар баъд медихад медихам
  бармегардонад воридот фуруш устод чаноби хамаи хама марка маркаи намуди дода фурухта номинаш номаш бар`.split(/\s+/));

function knownWords(desk: Desk | null) {
  const known = new Map<string, string>();
  for (const mark of makerMarks) known.set(mark, mark);
  if (!desk) return known;
  const add = (name: unknown) => {
    for (const part of String(name || '').toLowerCase().split(/[\s\-–/]+/)) {
      if (part.length < 2 || /^([сц]емент|завод|корхона|марка)$/.test(part)) continue;
      // A maker in the question is already a marker; the bare word left there is a person.
      if (makerOf(part)) continue;
      known.set(fold(part), part);
    }
  };
  for (const row of [...desk.buyers, ...desk.suppliers, ...desk.stock, ...desk.products]) add(row.name || row.product_name);
  return known;
}

const mark = (index: number) => `@${String(index).replace(/\d/g, (d) => 'абвгдежзик'[Number(d)])}@`;

export type TajikInput = { text: string; party: string; tajik: boolean };

/** Rewrites a Tajik question into the vocabulary of the base rules. Russian and Uzbek pass through. */
export function readTajik(input: string, desk: Desk | null, norm: (text: string) => string): TajikInput {
  const original = norm(input);
  const plain = ` ${short(input)} `.trim();
  if (/^(?:ассалому?|салом|салам|ердамчи)(?: (?:алайкум|алейкум|ердамчи|бар шумо|ба шумо|дуст|ака))*$/.test(plain)) {
    return { text: 'салом', party: '', tajik: true };
  }

  const known = knownWords(desk);
  const kept: string[] = [];
  const spelling = new Map<string, string>();
  let tokens: Token[] = [];
  for (const raw of original.match(/\d+(?:[.,]\d+)?|[^\s.,!?;:«»"()—]+/g) ?? []) {
    const word = raw.replace(/^-+|-+$/g, '');
    if (!word) continue;
    const f = fold(word);
    const hit = known.get(f) ?? (f.length > 4 && f.endsWith('ро') ? known.get(f.slice(0, -2).replace(/-$/, '')) : undefined);
    if (hit) {
      tokens.push({ raw: hit, f: mark(kept.length) });
      kept.push(hit);
      continue;
    }
    if (!spelling.has(f)) spelling.set(f, word);
    tokens.push({ raw: word, f });
  }
  tokens = digitsFor(tokens.map((token) => (/\d/.test(token.f) ? token : { ...token, f: token.f.replace(/-/g, '') })));
  const text = ` ${tokens.map((token) => token.f).join(' ')} `;
  const restore = (value: string) => kept.reduce((acc, name, i) => acc.split(mark(i)).join(name), value).replace(/\s+/g, ' ').trim();

  const bare = swap(swap(text, unpaid, '#'), paidForm, '#');
  const counted = /\d/.test(text);
  const sale = has(bare, saleVerb) || (counted && has(bare, giveVerb));
  const receipt = !sale && has(bare, receiptVerb) && (counted || !has(bare, `охир${W}|руйхат${W}|воридот${W}`));
  if ((sale || receipt) && !original.includes('?') && !has(bare, askWord)) {
    let out = swap(text, unpaid, '$долг');
    out = swap(out, paidForm, '$оплатил');
    out = swap(out, sale ? `${saleVerb}|${giveVerb}` : receiptVerb, sale ? '$продал' : '$пришло');
    out = swap(out, creditForm, '$долг');
    out = swap(out, 'дархол', '$сразу');
    return writeForm(out, sale, spelling, restore);
  }

  let out = text;
  for (const [source, to] of topics) out = swap(out, source, to);
  if (out === text) return { text: original, party: '', tajik: false };
  return { text: restore(out) + (original.includes('?') ? '?' : ''), party: '', tajik: true };
}

const amount = '(\\d{1,3}(?: \\d{3})+|\\d+)';

function writeForm(text: string, sale: boolean, spelling: Map<string, string>, restore: (value: string) => string): TajikInput {
  let price = '';
  const take = (_all: string, value: string) => { price = value.replace(/ /g, ''); return ' '; };
  // «55000 сумӣ», «нархи 55000», «ҳар халта 55000», «аз 55000 сум».
  let out = text.replace(new RegExp(` (?:аз )?${amount} ?-?сумг?и `), take);
  out = out.replace(new RegExp(` (?:(?:бо|ба) )?(?:(?:нарх|бахо|арзиш)[а-я]*(?: (?:хар |як )?халта[а-я]*)?|хар(?: як)? халта[а-я]*|халтааш) ${amount} `),
    (all, value) => (price ? all : take(all, value)));
  if (!price) out = out.replace(new RegExp(` аз ${amount} сум(?= )`), take);
  out = out.replace(/(\d) ?(?:тонн|тон)[а-я]*(?= )/g, '$1 $тонн');
  out = out.replace(/(\d) ?(халта|коп)/g, '$1 $2');

  const list = out.trim().split(/ +/);
  const isName = (token: string) => /^[а-я]{3,}$/.test(token) && !filler.has(token)
    && !/^(халта|[сц][еи]мент|тонн|марка|коп|имруз|нагд|мешк)/.test(token);
  const lead = sale ? /^(ба|барои)$/ : /^аз$/;
  let party = '';
  list.forEach((token, i) => {
    if (party || !lead.test(token)) return;
    let j = i + 1;
    while (j < list.length && filler.has(list[j])) j += 1;
    if (j < list.length && isName(list[j])) party = list[j];
  });
  if (!party) party = list.find(isName) ?? '';

  const mapped = list.map((token) => {
    if (token.startsWith('$')) return token.slice(1);
    if (token.startsWith('@')) return restore(token);
    if (/^халта/.test(token)) return 'мешков';
    if (/^[сц][еи]мент/.test(token)) return `${token[0]}емент`;
    if (/^тон/.test(token) && !isName(token)) return 'тонна';
    if (/^марка/.test(token)) return 'марка';
    if (filler.has(token)) return '';
    return spelling.get(token) ?? token;
  }).filter(Boolean);
  if (price) mapped.push('по', price);

  const name = (spelling.get(party) ?? party).replace(/-ро$/, '');
  return { text: mapped.join(' '), party: name ? name[0].toUpperCase() + name.slice(1) : '', tajik: true };
}

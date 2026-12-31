import { Desk, Row, get, list } from './api';
import type { Lang } from './i18n';
import { withoutScenario } from './scenarioFilter';
import { bags, bagsPerTon, dayKey, localDay, money } from './pages/format';
import { lastPriceTon } from './pages/Sales';
import { debtLeft } from './pages/Overview';
import { TajikInput, readTajik, tajikPhrases } from './assistantTajik';
import { makerMarks, makerName, makerOf, makersIn, markMakers } from './cementMakers';

// Ёрдамчи answers only from warehouse data and never writes anything itself.
// A sale or receipt from text comes back as a draft; the person confirms it in the chat.

export type LedgerDraft = {
  kind: 'sale' | 'receipt';
  productId: number;
  bags: number;
  /** Buyer for a sale, supplier for a receipt. */
  party: string;
  partyKnown: boolean;
  priceBag: number;
  /** Sale only: null means payment was not said and must be chosen before save. */
  credit: boolean | null;
};

/** @deprecated Use LedgerDraft; kept as an alias for older imports. */
export type SaleIntent = LedgerDraft;

export type Reply = { text: string; lang: Lang; draft?: LedgerDraft };

export type AskContext = { desk: Desk | null; token: string | null; boss: boolean; uiLang: Lang };

// ---------- text normalisation ----------

const latinPairs: [RegExp, string][] = [
  [/o['’‘ʻ`]/g, 'ў'],
  [/g['’‘ʻ`]/g, 'ғ'],
  [/sh/g, 'ш'],
  [/ch/g, 'ч'],
  [/yo/g, 'ё'],
  [/yu/g, 'ю'],
  [/ya/g, 'я'],
  [/ye/g, 'е'],
];

const latinLetters: Record<string, string> = {
  a: 'а', b: 'б', c: 'с', d: 'д', e: 'е', f: 'ф', g: 'г', h: 'ҳ', i: 'и', j: 'ж', k: 'к', l: 'л', m: 'м',
  n: 'н', o: 'о', p: 'п', q: 'қ', r: 'р', s: 'с', t: 'т', u: 'у', v: 'в', w: 'в', x: 'х', y: 'й', z: 'з',
};

/** Lower-case Cyrillic form of a question, so Uzbek Latin and Cyrillic match the same words. */
export function normalize(text: string) {
  let out = text.toLowerCase();
  for (const [pattern, to] of latinPairs) out = out.replace(pattern, to);
  return out.replace(/[a-z]/g, (ch) => latinLetters[ch] ?? ch).replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
}

const uzWords = /(^|[\s,.!?])(сотдим|сотдик|сотди|сотилди|сотув|савдо|омбор|қолдиқ|колдик|қанча|канча|нечта|бугун|кеча|қарз|карз|насия|ҳисобот|хисобот|харидор|юкчи|ёрдам|ердам|салом|ассалом|нима|қоп|коп|борми|йук|йўқ|қилинг|айт|кўрсат|маслаҳат|фойда|тушум|кирим|ойлик|ҳафта)/;
const ruWords = /(^|[\s,.!?])(сколько|какой|какие|продал|продали|продажи|остаток|остатки|долг|долги|должен|отч[её]т|мешк|покажи|кто|что|выручк|прибыл|приход|грузчик|склад|сегодня|вчера|месяц|подскаж|привет|здравствуй)/;

/** Language of the question; Uzbek answers are always in Cyrillic. */
export function language(question: string, fallback: Lang): Lang {
  if (fallback === 'tg') return 'tg';
  // A cement maker's name («Huaxin», «Моҳир») says nothing about the language.
  const raw = question.toLowerCase().replace(/[a-zа-яёўқғҳӣӯҷ]+/g, (word) => (makerOf(normalize(word)) ? ' ' : word));
  if (/[ўқғҳ]/.test(raw)) return 'uz';
  const latin = raw.replace(/[^a-z]/g, '').length;
  const cyr = raw.replace(/[^а-яё]/g, '').length;
  if (latin >= 3 && latin > cyr) return 'uz';
  if (/[ыщ]/.test(raw) || ruWords.test(raw) || /[а-я](ая|ое|ые|ть|ться|тся)([\s,.!?]|$)|(^|\s)(как|где|почему|зачем|завтра|можно|нужно)([\s,.!?]|$)/.test(raw)) return 'ru';
  if (uzWords.test(normalize(raw))) return 'uz';
  return fallback;
}

// ---------- phrases ----------

const phrases = {
  ru: {
    greet: 'Ассалому алейкум! Я Ёрдамчи. Спросите про остаток, продажи, долги или отчёт. Продажа: «продал 10 мешков М400 Рустаму в долг». Приход: «пришло 100 мешков М400 от завода». Записываю только после подтверждения.',
    welcome: 'Ассалому алейкум, чем могу помочь?',
    voiceMissing: 'Голос сейчас недоступен, ответы будут только текстом.',
    geminiMissing: 'Ключ Gemini не задан на сервере. Помощник работает как раньше. Добавьте GEMINI_API_KEY в настройках Render.',
    todayTitle: 'Отчёт за сегодня, {date}.',
    todaySold: 'Сегодня продано {bags} мешк. цемента, это {tons} т: {n} продаж на {sum} сум.',
    todayNone: 'Сегодня продаж ещё не было.',
    todayCredit: 'Из них в долг — {sum} сум.',
    todayNoCredit: 'В долг сегодня не продавали.',
    todayCash: 'В кассе за сегодня {sum} сум.',
    todayStock: 'На складе осталось {bags} мешк., это {tons} т.',
    todayDebtors: 'Должники:',
    todayDebtor: '{name} должен {sum} сум, обещал вернуть до {due}{late}.',
    todayDebtorLate: ', просрочено на {d} дн.',
    todayNoDebtors: 'Должников нет.',
    todayMore: 'И ещё должников: {n}.',
    help: 'Я умею:\n— показать остаток цемента по маркам, в мешках и тоннах;\n— рассказать о продажах за день, неделю или месяц;\n— показать долги и кто когда обещал вернуть;\n— собрать отчёт с выручкой и прибылью;\n— подсказать, на что обратить внимание;\n— подготовить продажу или приход из текста или голоса. Записываю только после вашего подтверждения.',
    offTopic: 'Я отвечаю только про склад: остатки, приход, продажи, долги и отчёты.',
    bossOnly: 'Это видит только руководитель.',
    loading: 'Данные склада ещё загружаются.',
    signedOut: 'Войдите в систему, и я отвечу по данным склада.',
    failed: 'Не получилось загрузить данные: {error}',
    unit: 'мешк.',
    sum: 'сум',
    stockHead: 'Остаток на складе: {bags} мешк., {tons} т.',
    stockLine: '{name}: {bags} мешк. ({tons} т)',
    stockLow: ' — ниже минимума ({min} мешк.)',
    stockEmpty: 'Марок на складе пока нет.',
    periodToday: 'за сегодня',
    periodYesterday: 'за вчера',
    periodWeek: 'за 7 дней',
    periodMonth: 'за этот месяц',
    salesHead: 'Продажи {period}: {bags} мешк. ({tons} т) на {sum} сум, продаж: {n}.\nОплачено {paid} сум, в долг {credit} сум.',
    salesLine: '{name}: {bags} мешк., {sum} сум',
    salesNone: 'Продаж {period} нет.',
    debtsHead: 'Открытых долгов: {n} на {sum} сум. Просрочено: {late}.',
    debtLine: '{name} — {sum} сум, обещал вернуть до {due}',
    debtLate: ' (просрочено на {d} дн.)',
    debtsNone: 'Открытых долгов нет.',
    debtPerson: '{name} должен {sum} сум.',
    debtPersonNone: 'У клиента {name} долгов нет.',
    reportHead: 'Отчёт {period}:\nВыручка {revenue} сум (оплачено {paid}, в долг {credit}).\nПродано {bags} мешк. ({tons} т), продаж: {n}.\nПрибыль {profit} сум.',
    reportBrand: '{name}: {bags} мешк., выручка {revenue}, прибыль {profit}',
    reportNoCost: 'Нет цены закупки у: {names} — прибыль по ним не посчитана.',
    reportWriteoff: 'Списано {bags} мешк.',
    reportNone: 'Продаж {period} нет.',
    receiptsHead: 'Последние приходы:',
    receiptLine: '{date} · {name}: {bags} мешк., поставщик {supplier}, {price} сум за мешок',
    receiptsNone: 'Приходов пока нет.',
    loadersHead: 'Грузчики за этот месяц:',
    loaderLine: '{name}: {tons} т, заработок {sum} сум',
    loadersNone: 'Данных по грузчикам за этот месяц нет.',
    hintsHead: 'На что обратить внимание:',
    hintLow: '{name}: осталось {bags} мешк., минимум {min}.',
    hintNegative: '{name}: остаток в минусе ({bags} мешк.). Проверьте приход или проведите инвентаризацию.',
    hintOverdue: 'Просрочено долгов: {n} на {sum} сум. Дольше всех ждём от {name} — {d} дн.',
    hintOld: 'Долгов старше 30 дней: {n}.',
    hintNoCost: 'Нет цены закупки: {names}.',
    hintsNone: 'Всё в порядке: остатки выше минимума, просроченных долгов нет.',
    saleCheck: 'Проверьте продажу и нажмите «Подтвердить» или скажите «да». Без подтверждения ничего не записывается.',
    saleNoQty: 'Не понял количество. Напишите, например: «продал 10 мешков М400 Рустаму в долг».',
    saleNoBrand: 'На складе нет ни одной марки. Сначала добавьте марку в разделе «Остатки».',
    brandAbsent: 'Марки «{brand}» на складе нет. Сначала добавьте её в разделе «Остатки». Сейчас есть: {names}.',
    saleAskBrand: 'Какой товар? На складе: {names}.',
    saleAskParty: 'Кому продали? Назовите покупателя.',
    saleAmbiguousParty: 'Нашёл похожих: {names}. Кого выбрать?',
    saleNewParty: 'Покупателя «{name}» в базе нет. Подтвердите — создам нового, или выберите другого в карточке.',
    saleAskPay: 'Сразу оплатил или в долг? Выберите в карточке или скажите «оплатил» / «в долг».',
    saleSaved: 'Записал: {buyer}, {name}, {bags} мешк. на {sum} сум — {pay}.',
    saleCancelled: 'Отменено, ничего не записано.',
    receiptCheck: 'Проверьте приход и нажмите «Подтвердить» или скажите «да». Без подтверждения ничего не записывается.',
    receiptNoQty: 'Не понял количество. Например: «пришло 100 мешков М400 от завода».',
    receiptAskBrand: 'Какой товар пришёл? На складе: {names}.',
    receiptAskParty: 'От кого приход? Назовите поставщика.',
    receiptAmbiguousParty: 'Похожие поставщики: {names}. Кого выбрать?',
    receiptNewParty: 'Поставщика «{name}» в базе нет. Подтвердите — создам нового, или выберите другого в карточке.',
    receiptSaved: 'Записал приход: {supplier}, {name}, {bags} мешк.{price}.',
    receiptCancelled: 'Отменено, ничего не записано.',
    paid: 'оплачено',
    credit: 'в долг',
  },
  uz: {
    greet: 'Ассалому алайкум! Мен Ёрдамчиман. Қолдиқ, савдо, қарзлар ёки ҳисобот ҳақида сўранг. Савдо: «Рустамга 10 қоп М400 қарзга сотдим». Кирим: «заводдан 100 қоп М400 келди». Фақат тасдиқдан кейин ёзаман.',
    welcome: 'Ассалому алайкум, сизга қандай ёрдам бера оламан?',
    voiceMissing: 'Ўзбекча овоз ҳозир мавжуд эмас, жавоблар фақат матн кўринишида бўлади.',
    geminiMissing: 'Серверда Gemini калити йўқ. Ёрдамчи аввалгидек ишлайди. Render созламаларига GEMINI_API_KEY қўшинг.',
    todayTitle: 'Бугунги ҳисобот, {date}.',
    todaySold: 'Бугун {bags} қоп цемент сотилди, бу {tons} тонна: жами {sum} сўмлик {n} та савдо.',
    todayNone: 'Бугун ҳали савдо бўлмади.',
    todayCredit: 'Шундан {sum} сўмлиги қарзга берилди.',
    todayNoCredit: 'Бугун қарзга сотилмади.',
    todayCash: 'Кассада бугун {sum} сўм бор.',
    todayStock: 'Омборда {bags} қоп, яъни {tons} тонна цемент қолди.',
    todayDebtors: 'Қарздорлар:',
    todayDebtor: '{name} {sum} сўм қарздор, {due} гача тўлаши керак{late}.',
    todayDebtorLate: ', муддати {d} кун ўтган',
    todayNoDebtors: 'Қарздорлар йўқ.',
    todayMore: 'Яна {n} та қарздор бор.',
    help: 'Мен қуйидагиларни биламан:\n— цемент қолдиғини маркалар бўйича, қоп ва тоннада кўрсатаман;\n— кунлик, ҳафталик ёки ойлик савдони айтаман;\n— қарзларни ва ким қачон тўлашга ваъда берганини кўрсатаман;\n— тушум ва фойда билан ҳисобот тузаман;\n— нимага эътибор бериш кераклигини айтаман;\n— матн ёки овоздан савдо ёки кирим тайёрлайман. Уни фақат сиз тасдиқлаганингиздан кейин ёзаман.',
    offTopic: 'Мен фақат омбор ҳақида жавоб бераман: қолдиқ, кирим, савдо, қарзлар ва ҳисоботлар.',
    bossOnly: 'Буни фақат раҳбар кўради.',
    loading: 'Омбор маълумотлари ҳали юкланмоқда.',
    signedOut: 'Тизимга киринг, шунда омбор маълумотлари бўйича жавоб бераман.',
    failed: 'Маълумотни юклаб бўлмади, бироздан кейин яна сўранг.',
    unit: 'қоп',
    sum: 'сўм',
    stockHead: 'Омборда ҳозир {bags} қоп, {tons} тонна бор.',
    stockLine: '{name}: {bags} қоп ({tons} т)',
    stockLow: ' — энг кам миқдордан паст ({min} қоп)',
    stockEmpty: 'Омборда ҳали марка йўқ.',
    periodToday: 'Бугунги',
    periodYesterday: 'Кечаги',
    periodWeek: 'Охирги 7 кунлик',
    periodMonth: 'Шу ойги',
    salesHead: '{period} савдо: {bags} қоп ({tons} т), жами {sum} сўм, {n} та савдо.\nТўланди: {paid} сўм, тўланмади: {credit} сўм.',
    salesLine: '{name}: {bags} қоп, {sum} сўм',
    salesNone: '{period} савдо йўқ.',
    debtsHead: 'Очиқ қарзлар: {n} та, жами {sum} сўм. Муддати ўтгани: {late} та.',
    debtLine: '{name} — {sum} сўм, {due} гача тўлашга ваъда берган',
    debtLate: ' (муддати {d} кун ўтган)',
    debtsNone: 'Очиқ қарз йўқ.',
    debtPerson: '{name}нинг қарзи: {sum} сўм.',
    debtPersonNone: '{name}нинг қарзи йўқ.',
    reportHead: '{period} ҳисобот:\nТушум {revenue} сўм (тўланди {paid}, тўланмади {credit}).\nСотилди {bags} қоп ({tons} т), {n} та савдо.\nФойда {profit} сўм.',
    reportBrand: '{name}: {bags} қоп, тушум {revenue}, фойда {profit}',
    reportNoCost: '{names} учун харид нархи йўқ, фойда ҳисобланмади.',
    reportWriteoff: 'Ҳисобдан чиқарилди: {bags} қоп.',
    reportNone: '{period} савдо йўқ.',
    receiptsHead: 'Охирги киримлар:',
    receiptLine: '{date} · {name}: {bags} қоп, етказиб берувчи {supplier}, қопи {price} сўм',
    receiptsNone: 'Ҳали кирим йўқ.',
    loadersHead: 'Шу ойги юкчилар:',
    loaderLine: '{name}: {tons} т, иш ҳақи {sum} сўм',
    loadersNone: 'Шу ой юкчилар бўйича маълумот йўқ.',
    hintsHead: 'Эътибор беринг:',
    hintLow: '{name}: {bags} қоп қолди, энг ками {min} қоп бўлиши керак.',
    hintNegative: '{name}: қолдиқ минусда ({bags} қоп). Киримни текширинг ёки инвентаризация қилинг.',
    hintOverdue: 'Муддати ўтган қарзлар: {n} та, {sum} сўм. Энг узоқ кутаётганимиз — {name}, {d} кун.',
    hintOld: '30 кундан эски қарзлар: {n} та.',
    hintNoCost: 'Харид нархи йўқ: {names}.',
    hintsNone: 'Ҳаммаси жойида: қолдиқлар етарли, муддати ўтган қарз йўқ.',
    saleCheck: 'Савдони текширинг ва «Тасдиқлаш» тугмасини босинг ёки «ҳа» денг. Тасдиқсиз ҳеч нарса ёзилмайди.',
    saleNoQty: 'Миқдорни тушунмадим. Масалан, шундай ёзинг: «Рустамга 10 қоп М400 қарзга сотдим».',
    saleNoBrand: 'Омборда ҳали марка йўқ. Аввал «Қолдиқ» бўлимида марка қўшинг.',
    brandAbsent: '«{brand}» маркаси омборда йўқ. Аввал уни «Қолдиқ» бўлимида қўшинг. Ҳозир бор: {names}.',
    saleAskBrand: 'Қайси маҳсулот? Омборда: {names}.',
    saleAskParty: 'Кимга сотилди? Харидорни айтинг.',
    saleAmbiguousParty: 'Ўхшашлари топилди: {names}. Қайсиси?',
    saleNewParty: '«{name}» харидори базада йўқ. Тасдиқланг — янгисини яратаман, ёки карточкадан бошқасини танланг.',
    saleAskPay: 'Дарҳол тўладими ёки қарзга? Карточкадан танланг ёки «тўлади» / «қарзга» денг.',
    saleSaved: 'Ёзилди: {buyer}, {name}, {bags} қоп, {sum} сўм — {pay}.',
    saleCancelled: 'Бекор қилинди, ҳеч нарса ёзилмади.',
    receiptCheck: 'Киримни текширинг ва «Тасдиқлаш» тугмасини босинг ёки «ҳа» денг. Тасдиқсиз ҳеч нарса ёзилмайди.',
    receiptNoQty: 'Миқдорни тушунмадим. Масалан: «заводдан 100 қоп М400 келди».',
    receiptAskBrand: 'Қайси маҳсулот келди? Омборда: {names}.',
    receiptAskParty: 'Кимдан кирим? Таъминотчини айтинг.',
    receiptAmbiguousParty: 'Ўхшаш таъминотчилар: {names}. Қайсиси?',
    receiptNewParty: '«{name}» таъминотчиси базада йўқ. Тасдиқланг — янгисини яратаман, ёки карточкадан бошқасини танланг.',
    receiptSaved: 'Кирим ёзилди: {supplier}, {name}, {bags} қоп{price}.',
    receiptCancelled: 'Бекор қилинди, ҳеч нарса ёзилмади.',
    paid: 'тўланди',
    credit: 'тўланмади',
  },
} as const;

export type Phrase = keyof typeof phrases.ru | 'salesPaid';
type Vars = Record<string, string | number>;

const spoken: Record<Lang, Partial<Record<Phrase, string>>> = { ...phrases, tg: tajikPhrases };

export function say(lang: Lang, key: Phrase, vars: Vars = {}) {
  const phrase: string = spoken[lang]?.[key] ?? (phrases.ru as Partial<Record<Phrase, string>>)[key] ?? '';
  return phrase.replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? ''));
}

// ---------- data helpers ----------

function productOf(desk: Desk, id: number) {
  return desk.products.find((row) => Number(row.id) === id);
}

function brands(desk: Desk) {
  return desk.stock.map((row) => {
    const id = Number(row.product_id ?? row.id);
    const product = productOf(desk, id);
    const perTon = bagsPerTon(product ?? row);
    return {
      id,
      name: String(row.name || row.product_name || product?.name || '—'),
      sku: String(row.sku || product?.sku || ''),
      perTon,
      ton: Number(row.stock_ton || 0),
      minTon: Number(row.min_stock_ton || product?.min_stock_ton || 0),
    };
  });
}

type Brand = ReturnType<typeof brands>[number];

const brandKey = (brand: Brand) => markMakers(normalize(brand.name));

/** Normalised question where «Huaxin», «Моҳир» and their misspellings become one marker each. */
function readQuestion(desk: Desk | null, question: string) {
  const isParty = (word: string) => Boolean(desk && partyIn([...desk.buyers, ...desk.suppliers], word));
  return markMakers(normalize(question), isParty, (rest) => Boolean(desk && gradesIn(desk, rest).length));
}

/** Brands named in the question; a maker plus a grade («Мохир М400») must match both. */
function brandsIn(desk: Desk, text: string): Brand[] {
  const makers = makersIn(text);
  const graded = gradesIn(desk, text);
  if (!makers.length) return graded;
  const made = brands(desk).filter((brand) => makers.some((mark) => brandKey(brand).includes(mark)));
  if (!made.length) return [];
  const same = (list: Brand[], brand: Brand) => list.some((item) => item.id === brand.id);
  const both = made.filter((brand) => same(graded, brand));
  const others = graded.filter((brand) => !same(made, brand));
  // «Мохир М400» is one brand; «М400 ... Мохир» apart may be two, so the person is asked.
  const together = makers.some((mark) => new RegExp(`${mark}[\\s-]*м[\\s-]?\\d{3}|м[\\s-]?\\d{3}[\\s-]+${mark}`).test(text));
  if (!others.length || together) return both.length ? both : made;
  return [...made, ...others];
}

/** Known makers that the question names but the warehouse does not hold. */
function absentMaker(desk: Desk, text: string) {
  const keys = brands(desk).map(brandKey);
  return makersIn(text).find((mark) => !keys.some((key) => key.includes(mark)));
}

/** Brands named by full name or by a token such as «М400» or «400». */
function gradesIn(desk: Desk, text: string): Brand[] {
  return brands(desk).filter((brand) => {
    const name = brandKey(brand);
    if (name && text.includes(name)) return true;
    return name.split(/[\s\-–/]+/).some((token) => {
      if (token.length < 3 || !/\d/.test(token)) return false;
      const digits = token.replace(/^\D+/, '');
      return text.includes(token) || new RegExp(`марк\\S*\\s+${digits}`).test(text);
    });
  });
}

function stem(word: string) {
  const clean = normalize(word);
  return clean.length > 4 ? clean.slice(0, -1) : clean;
}

function partyIn(rows: Row[], text: string): Row | undefined {
  const words = text.split(/[^a-zа-яўқғҳӣӯҷ0-9]+/i).filter(Boolean);
  let best: { row: Row; size: number } | undefined;
  for (const row of rows) {
    const parts = String(row.name || '').split(/\s+/).filter((part) => part.length >= 3 && !/^(ип|ооо|чп|мчж|хк|ytt|mchj)$/i.test(part));
    for (const part of parts) {
      const head = stem(part);
      if (head.length >= 3 && words.some((word) => word.startsWith(head)) && (!best || head.length > best.size)) {
        best = { row, size: head.length };
      }
    }
  }
  return best?.row;
}

/** A known buyer whose name appears in the question in any grammatical form. */
function buyerIn(desk: Desk, text: string): Row | undefined {
  return partyIn(desk.buyers, text);
}

function supplierIn(desk: Desk, text: string): Row | undefined {
  return partyIn(desk.suppliers, text);
}

/** Simple edit distance for fuzzy “did you mean?” suggestions. */
function editDistance(a: string, b: string) {
  const left = normalize(a);
  const right = normalize(b);
  if (left === right) return 0;
  const rows = left.length + 1;
  const cols = right.length + 1;
  const grid = Array.from({ length: rows }, () => Array<number>(cols).fill(0));
  for (let i = 0; i < rows; i += 1) grid[i][0] = i;
  for (let j = 0; j < cols; j += 1) grid[0][j] = j;
  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      grid[i][j] = Math.min(grid[i - 1][j] + 1, grid[i][j - 1] + 1, grid[i - 1][j - 1] + cost);
    }
  }
  return grid[left.length][right.length];
}

function similarParties(rows: Row[], name: string, limit = 3): Row[] {
  const needle = normalize(name);
  if (needle.length < 2) return [];
  return rows
    .map((row) => {
      const full = normalize(String(row.name || ''));
      const parts = full.split(/\s+/);
      let dist = editDistance(needle, full);
      for (const part of parts) dist = Math.min(dist, editDistance(needle, part));
      if (full.includes(needle) || needle.includes(full.split(/\s+/)[0] || '')) dist = Math.min(dist, 1);
      return { row, dist };
    })
    .filter((item) => item.dist <= Math.max(2, Math.floor(needle.length / 3)))
    .sort((a, b) => a.dist - b.dist)
    .slice(0, limit)
    .map((item) => item.row);
}

function similarBrands(all: Brand[], text: string, noise: Set<string>): Brand[] {
  const scored: { brand: Brand; dist: number }[] = [];
  for (const brand of all) {
    // Makers have their own spelling rules; guessing here would turn «Тоҳир» into «Мохир».
    const name = makerMarks.reduce((key, mark) => key.split(mark).join(' '), brandKey(brand)).replace(/\s+/g, ' ').trim();
    if (!name) continue;
    let dist = 99;
    for (const word of text.split(/[^a-zа-яўқғҳӣӯҷ0-9]+/i).filter(Boolean)) {
      if (noise.has(word) || wordValue(word) !== undefined || multipliers[word]) continue;
      if (word.length < 3 && !/\d/.test(word)) continue;
      dist = Math.min(dist, editDistance(word, name), ...name.split(/[\s\-–/]+/).map((part) => editDistance(word, part)));
      if (name.includes(word) && word.length >= 4) dist = Math.min(dist, 1);
    }
    if (dist <= 2) scored.push({ brand, dist });
  }
  scored.sort((a, b) => a.dist - b.dist);
  const seen = new Set<number>();
  return scored.filter((item) => {
    if (seen.has(item.brand.id)) return false;
    seen.add(item.brand.id);
    return true;
  }).map((item) => item.brand);
}

type Period = { from: string; to: string; key: 'periodToday' | 'periodYesterday' | 'periodWeek' | 'periodMonth' };

function periodIn(text: string, fallback: Period['key'] = 'periodToday'): Period {
  const today = new Date();
  const back = (days: number) => {
    const date = new Date();
    date.setDate(date.getDate() - days);
    return localDay(date);
  };
  if (/вчера|кеча/.test(text)) return { from: back(1), to: back(1), key: 'periodYesterday' };
  if (/недел|ҳафта|хафта|7 дн|7 кун/.test(text)) return { from: back(6), to: localDay(), key: 'periodWeek' };
  if (/месяц|месяч|ойлик|(^|\s)ой(да|ги|нинг)?(\s|$)|бу ой|шу ой/.test(text)) {
    return { from: localDay(new Date(today.getFullYear(), today.getMonth(), 1)), to: localDay(), key: 'periodMonth' };
  }
  if (/сегодня|бугун/.test(text)) return { from: localDay(), to: localDay(), key: 'periodToday' };
  if (fallback === 'periodMonth') return { from: localDay(new Date(today.getFullYear(), today.getMonth(), 1)), to: localDay(), key: 'periodMonth' };
  return { from: localDay(), to: localDay(), key: 'periodToday' };
}

const tgMonths = ['январ', 'феврал', 'март', 'апрел', 'май', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр'];

const uzMonths = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];

/** Uzbek dates read as «20-декабрь», which the voice turns into «йигирманчи декабрь». */
function dayText(date: Date, lang: Lang) {
  const pad = (n: number) => String(n).padStart(2, '0');
  if (lang === 'tg') return `${date.getDate()} ${tgMonths[date.getMonth()]}`;
  return lang === 'uz' ? `${date.getDate()}-${uzMonths[date.getMonth()]}` : `${pad(date.getDate())}.${pad(date.getMonth() + 1)}`;
}

function shortDue(value: unknown, lang: Lang) {
  const date = new Date(String(value || ''));
  if (Number.isNaN(date.getTime())) return '—';
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  if (lang === 'tg') return `${dayText(date, lang)}, соати ${date.getHours()}:${time.slice(3)}`;
  return lang === 'uz' ? `${dayText(date, lang)}, соат ${time}` : `${dayText(date, lang)} ${time}`;
}

/** Tons without trailing zeros: 20,5 rather than 20.500. */
function tonsText(value: unknown) {
  return Number(Number(value || 0).toFixed(3)).toLocaleString('ru-RU', { maximumFractionDigits: 3 });
}

// ---------- numbers in words ----------

const numberWords: Record<string, number> = {
  один: 1, одна: 1, одну: 1, одного: 1, два: 2, две: 2, двух: 2, три: 3, трех: 3, четыре: 4, пять: 5, шесть: 6, семь: 7,
  восемь: 8, девять: 9, десять: 10, одиннадцать: 11, двенадцать: 12, тринадцать: 13, четырнадцать: 14, пятнадцать: 15,
  шестнадцать: 16, семнадцать: 17, восемнадцать: 18, девятнадцать: 19, двадцать: 20, тридцать: 30, сорок: 40,
  пятьдесят: 50, шестьдесят: 60, семьдесят: 70, восемьдесят: 80, девяносто: 90, сто: 100, двести: 200, триста: 300,
  четыреста: 400, пятьсот: 500, шестьсот: 600, семьсот: 700, восемьсот: 800, девятьсот: 900,
  бир: 1, икки: 2, уч: 3, тўрт: 4, турт: 4, беш: 5, олти: 6, етти: 7, саккиз: 8, тўққиз: 9, туккиз: 9,
  ўн: 10, ун: 10, йигирма: 20, ўттиз: 30, уттиз: 30, қирқ: 40, кирк: 40, эллик: 50, еллик: 50, олтмиш: 60,
  етмиш: 70, саксон: 80, тўқсон: 90, туксон: 90,
};
const multipliers: Record<string, number> = { юз: 100, тысяча: 1000, тысячи: 1000, тысяч: 1000, минг: 1000 };

function wordValue(word: string) {
  if (word in numberWords) return numberWords[word];
  const bare = word.replace(/(та|тасини|тани)$/, '');
  return bare !== word && bare in numberWords ? numberWords[bare] : undefined;
}

/** First number in the text, written with digits or with Russian/Uzbek words. */
function firstNumber(text: string): number | undefined {
  const digits = text.match(/(\d+(?:[.,]\d+)?)/);
  const words = text.split(/\s+/);
  let total = 0;
  let current = 0;
  let started = -1;
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i].replace(/[^а-яўқғҳ]/g, '');
    const mult = multipliers[word];
    const value = wordValue(word);
    if (mult) {
      current = (current || 1) * mult;
      if (mult >= 1000) {
        total += current;
        current = 0;
      }
      if (started < 0) started = i;
    } else if (value !== undefined) {
      current += value;
      if (started < 0) started = i;
    } else if (started >= 0) {
      break;
    }
  }
  const fromWords = total + current;
  if (digits && (!fromWords || text.indexOf(digits[1]) < text.indexOf(words[Math.max(started, 0)]))) {
    return Number(digits[1].replace(',', '.'));
  }
  return fromWords || undefined;
}

// ---------- sale / receipt from text ----------

const saleVerb = /(^|\s)(продал|продала|продали|продаю|отпустил|отпустила|отгрузил|отгрузила|сотдим|сотдик|сотдилар|сотди|бердим|бердик)(\s|$|[,.!])/;
/** Write-intent for incoming stock; questions without a quantity stay on the receipts Q&A path. */
const receiptVerb = /(^|\s)(пришло|пришли|привезли|привезла|привез|поступило|поступил|закупили|закупил|приняли|принял|кирим\s*қил|кирим\s*кил|олиб\s*келдик|олиб\s*келди|олиб\s*келдим)(\s|$|[,.!])|(^|\s)(келди|келган)(\s|$|[,.!])/;
export const creditWords = /в долг|долг|в кредит|рассрочк|потом отдаст|насия|қарзга|карзга|қарз/;
export const paidWords = /оплатил|оплачено|оплатила|наличн|сразу|тўлади|тулади|тўланди|туланди|нақд|накд|пулини берди|пулга/;
export const yesWords = /^(да|даа|йес|yes|ha|ҳа|ха|тасдиқ|тасдик|тасдиқла|подтверд\w*|запиш\w*|ok|ок)[\s!.]*$/i;
export const noWords = /^(нет|не|йўқ|йок|yo'?q|bekor|отмен\w*|бекор)[\s!.]*$/i;
const askWords = /\?|(^|\s)(что|кто|кому|сколько|когда|какие|какой|куда|откуда|нима|ким|кимга|қанча|канча|нечта|қачон|качон|қаердан|каердан)(\s|$)/;

const saleNoise = new Set([
  ...makerMarks,
  'продал', 'продала', 'продали', 'продаю', 'отпустил', 'отпустила', 'отгрузил', 'отгрузила', 'в', 'на', 'по', 'за', 'и', 'для', 'от',
  'долг', 'долгу', 'кредит', 'мешок', 'мешка', 'мешков', 'мешки', 'тонн', 'тонна', 'тонны', 'тонну', 'т', 'сум', 'сума', 'сумм',
  'цемент', 'цемента', 'марки', 'марка', 'клиенту', 'покупателю', 'наличными', 'оплатил', 'оплачено', 'сразу', 'сегодня', 'штук',
  'сотдим', 'сотдик', 'сотдилар', 'сотди', 'бердим', 'бердик', 'қоп', 'коп', 'қопни', 'тонна', 'сўм', 'сум', 'қарзга', 'карзга',
  'насияга', 'насия', 'нархи', 'нархда', 'дан', 'семент', 'сементни', 'цементни', 'бугун', 'нақд', 'накд', 'пулга', 'тўлади', 'та',
]);

const receiptNoise = new Set([
  ...saleNoise,
  'пришло', 'пришли', 'привезли', 'привезла', 'привез', 'поступило', 'поступил', 'закупили', 'закупил', 'приняли', 'принял',
  'кирим', 'келди', 'келган', 'олиб', 'келдик', 'келдим', 'поставщик', 'поставщика', 'етказиб', 'берувчи',
  'от', 'из', 'с',
]);

function cleanPartyWord(word: string, lang: Lang) {
  let name = word;
  if (/(дан|данги|данми)$/.test(name) && name.length > 5) name = name.replace(/(дан|данги|данми)$/, '');
  if (/(га|ка|қа)$/.test(name) && name.length > 4) name = name.slice(0, -2);
  else if (lang === 'ru' && /[ую]$/.test(name) && name.length > 4) name = name.slice(0, -1);
  else if (lang === 'ru' && /(а|я)$/.test(name) && /завод|фабрик|компан|баз/.test(name) && name.length > 4) {
    /* keep genitive-like supplier stems ending with а */
  } else if (lang === 'ru' && /е$/.test(name) && name.length > 4) name = `${name.slice(0, -1)}а`;
  return name;
}

const tajikInput = (desk: Desk | null, question: string) => readTajik(question, desk, (value) => readQuestion(desk, value));

function guessPartyName(text: string, lang: Lang, skip: Set<string>, noise: Set<string>, tajik?: TajikInput) {
  if (tajik?.tajik) return tajik.party;
  const after = text.match(/(?:^|\s)(?:от|из|от\s+поставщика|дан)\s+([а-яўқғҳӣӯҷa-z0-9-]+)/i);
  if (after) {
    const raw = normalize(after[1]);
    if (!noise.has(raw) && !skip.has(raw) && raw.length >= 3) {
      const name = cleanPartyWord(raw, lang);
      return name ? name[0].toUpperCase() + name.slice(1) : '';
    }
  }
  const words = text.split(/[^а-яўқғҳӣӯҷa-z0-9-]+/i).filter(Boolean);
  for (const word of words) {
    if (noise.has(word) || skip.has(word) || /\d/.test(word) || wordValue(word) !== undefined || multipliers[word] || word.length < 3) continue;
    const name = cleanPartyWord(word, lang);
    if (name.length < 3) continue;
    return name[0].toUpperCase() + name.slice(1);
  }
  return '';
}

function paymentOf(text: string): boolean | null {
  const credit = creditWords.test(text);
  const paid = paidWords.test(text);
  if (credit && !paid) return true;
  if (paid) return false;
  return null;
}

function pullPrice(text: string): { priceBag: number; rest: string } {
  let rest = text;
  let priceBag = 0;
  const price = rest.match(/(?:по|нархи|нархда|нарҳи|баҳоси|за мешок)\s*(\d[\d\s]*\d|\d)/);
  if (price) {
    priceBag = Number(price[1].replace(/\s/g, ''));
    rest = rest.replace(price[0], ' ');
  }
  return { priceBag, rest };
}

function pullQty(rest: string, perTon: number): number {
  const tonMatch = rest.match(/(\d+(?:[.,]\d+)?)\s*(?:тонн[а-я]*|т)(?=[\s,.!?]|$)/);
  if (tonMatch) return Math.round(Number(tonMatch[1].replace(',', '.')) * perTon);
  return Math.round(firstNumber(rest) ?? 0);
}

function resolveBrand(desk: Desk, text: string, noise: Set<string>): Brand | 'empty' | 'ask' | Brand[] {
  const all = brands(desk);
  if (!all.length) return 'empty';
  const named = brandsIn(desk, text);
  if (named.length === 1) return named[0];
  if (named.length > 1) return named;
  if (makersIn(text).length) return 'ask';
  const fuzzy = similarBrands(all, text, noise);
  if (fuzzy.length === 1) return fuzzy[0];
  if (fuzzy.length > 1) return fuzzy.slice(0, 5);
  if (all.length === 1) return all[0];
  return 'ask';
}

function brandNames(list: Brand[]) {
  return list.map((brand) => brand.name).join(', ');
}

/** Brand name as Tajik answers show it: «Цемент М400» → «Сементи М400»; Russian bracket notes are left out. */
export function tajikBrand(name: string) {
  return name.replace(/\s*\([^)]*\)/g, '').replace(/(^|\s)[Цц]емент(?=\s|$)/g, '$1Сементи').trim() || name;
}

/**
 * Tajik answers show warehouse names in Tajik: «Цемент М400» → «Сементи М400», a bracket note in Russian
 * («(мешок 50 кг)») is left out. Only the shown text changes; matching still uses the stored names.
 */
function tajikAnswer(desk: Desk | null, text: string) {
  let out = text;
  const names = desk ? [...desk.stock, ...desk.products].map((row) => String(row.name || row.product_name || '')) : [];
  for (const name of [...new Set(names)].filter(Boolean).sort((a, b) => b.length - a.length)) {
    if (tajikBrand(name) !== name) out = out.split(name).join(tajikBrand(name));
  }
  return out;
}

function lastBuyBag(desk: Desk, productId: number, perTon: number) {
  const rows = desk.receipts.filter((row) => Number(row.product_id) === productId && row.status !== 'cancelled' && Number(row.unit_price_ton) > 0);
  if (!rows.length) return 0;
  const last = rows.slice().sort((a, b) => String(b.doc_date).localeCompare(String(a.doc_date)))[0];
  return Math.round(Number(last.unit_price_ton) / perTon);
}

export type ParseFail = 'noQty' | 'noBrand' | 'askBrand' | 'askParty' | 'ambiguousParty';
export type ParseOk = { draft: LedgerDraft; note?: 'newParty' | 'askPay' | 'both' };
export type ParseOut = ParseOk | ParseFail | null;

function finishDraft(
  kind: 'sale' | 'receipt',
  brand: Brand,
  bags: number,
  party: string,
  partyKnown: boolean,
  priceBag: number,
  credit: boolean | null,
): ParseOk {
  const draft: LedgerDraft = { kind, productId: brand.id, bags, party, partyKnown, priceBag, credit };
  let note: ParseOk['note'];
  if (!partyKnown && credit === null && kind === 'sale') note = 'both';
  else if (!partyKnown) note = 'newParty';
  else if (kind === 'sale' && credit === null) note = 'askPay';
  return { draft, note };
}

export function parseSale(desk: Desk, question: string, lang: Lang): ParseOut {
  const tajik = lang === 'tg' ? tajikInput(desk, question) : undefined;
  if (tajik) lang = tajik.tajik ? 'tg' : language(question, 'ru');
  const text = tajik ? tajik.text : readQuestion(desk, question);
  if (!saleVerb.test(text) || askWords.test(text)) return null;
  const brandOr = resolveBrand(desk, text, saleNoise);
  if (brandOr === 'empty') return 'noBrand';
  if (brandOr === 'ask' || Array.isArray(brandOr)) return 'askBrand';
  const brand = brandOr;

  let { priceBag, rest } = pullPrice(text);
  const brandTokens = new Set<string>();
  for (const token of brandKey(brand).split(/[\s\-–/]+/).filter((part) => part.length >= 3)) {
    brandTokens.add(token);
    rest = rest.replace(token, ' ');
  }
  const bags = pullQty(rest, brand.perTon);
  if (!(bags > 0)) return 'noQty';

  const known = buyerIn(desk, text);
  let party = known ? String(known.name) : '';
  let partyKnown = Boolean(known);
  if (!known) {
    const guessed = guessPartyName(rest, lang, brandTokens, saleNoise, tajik);
    if (!guessed) return 'askParty';
    const similar = similarParties(desk.buyers, guessed);
    if (similar.length > 1) return 'ambiguousParty';
    if (similar.length === 1) {
      party = String(similar[0].name);
      partyKnown = true;
    } else {
      party = guessed;
      partyKnown = false;
    }
  }
  if (!priceBag) {
    const last = lastPriceTon(desk.sales, brand.id);
    priceBag = last > 0 ? Math.round(last / brand.perTon) : 0;
  }
  return finishDraft('sale', brand, bags, party, partyKnown, priceBag, paymentOf(text));
}

export function parseReceipt(desk: Desk, question: string, lang: Lang): ParseOut {
  const tajik = lang === 'tg' ? tajikInput(desk, question) : undefined;
  if (tajik) lang = tajik.tajik ? 'tg' : language(question, 'ru');
  const text = tajik ? tajik.text : readQuestion(desk, question);
  if (!receiptVerb.test(text) || askWords.test(text)) return null;
  // Pure history questions like «последний кирим» stay on the Q&A path.
  if (/последн|охирги|недавн|сўнгги|список|рўйхат/.test(text) && !(firstNumber(text) || /(\d+(?:[.,]\d+)?)\s*(?:тонн|т|мешк|қоп|коп)/.test(text))) {
    return null;
  }
  const brandOr = resolveBrand(desk, text, receiptNoise);
  if (brandOr === 'empty') return 'noBrand';
  if (brandOr === 'ask' || Array.isArray(brandOr)) return 'askBrand';
  const brand = brandOr;

  let { priceBag, rest } = pullPrice(text);
  const brandTokens = new Set<string>();
  for (const token of brandKey(brand).split(/[\s\-–/]+/).filter((part) => part.length >= 3)) {
    brandTokens.add(token);
    rest = rest.replace(token, ' ');
  }
  const bags = pullQty(rest, brand.perTon);
  if (!(bags > 0)) return 'noQty';

  const known = supplierIn(desk, text);
  let party = known ? String(known.name) : '';
  let partyKnown = Boolean(known);
  if (!known) {
    const guessed = guessPartyName(rest, lang, brandTokens, receiptNoise, tajik);
    if (!guessed) return 'askParty';
    const similar = similarParties(desk.suppliers, guessed);
    if (similar.length > 1) return 'ambiguousParty';
    if (similar.length === 1) {
      party = String(similar[0].name);
      partyKnown = true;
    } else {
      party = guessed;
      partyKnown = false;
    }
  }
  if (!priceBag) priceBag = lastBuyBag(desk, brand.id, brand.perTon);
  return finishDraft('receipt', brand, bags, party, partyKnown, priceBag, null);
}

function draftReply(lang: Lang, kind: 'sale' | 'receipt', parsed: ParseOk): Reply {
  const lines: string[] = [];
  if (kind === 'sale') {
    if (parsed.note === 'askPay' || parsed.note === 'both') lines.push(say(lang, 'saleAskPay'));
    if (parsed.note === 'newParty' || parsed.note === 'both') lines.push(say(lang, 'saleNewParty', { name: parsed.draft.party }));
    lines.push(say(lang, 'saleCheck'));
  } else {
    if (parsed.note === 'newParty') lines.push(say(lang, 'receiptNewParty', { name: parsed.draft.party }));
    lines.push(say(lang, 'receiptCheck'));
  }
  return { text: lines.filter(Boolean).join('\n'), lang, draft: parsed.draft };
}

function failReply(lang: Lang, kind: 'sale' | 'receipt', fail: ParseFail, desk: Desk, question: string): Reply {
  const names = brandNames(brands(desk));
  if (fail === 'noQty') return { text: say(lang, kind === 'sale' ? 'saleNoQty' : 'receiptNoQty'), lang };
  if (fail === 'noBrand') return { text: say(lang, 'saleNoBrand'), lang };
  if (fail === 'askBrand') {
    const fuzzy = similarBrands(brands(desk), lang === 'tg' ? tajikInput(desk, question).text : readQuestion(desk, question), kind === 'sale' ? saleNoise : receiptNoise);
    const list = fuzzy.length ? brandNames(fuzzy) : names;
    return { text: say(lang, kind === 'sale' ? 'saleAskBrand' : 'receiptAskBrand', { names: list }), lang };
  }
  if (fail === 'ambiguousParty') {
    const tajik = lang === 'tg' ? tajikInput(desk, question) : undefined;
    const text = tajik ? tajik.text : readQuestion(desk, question);
    const guessed = guessPartyName(text, tajik && !tajik.tajik ? language(question, 'ru') : lang, new Set(), kind === 'sale' ? saleNoise : receiptNoise, tajik);
    const rows = similarParties(kind === 'sale' ? desk.buyers : desk.suppliers, guessed);
    return {
      text: say(lang, kind === 'sale' ? 'saleAmbiguousParty' : 'receiptAmbiguousParty', {
        names: rows.map((row) => row.name).join(', '),
      }),
      lang,
    };
  }
  return { text: say(lang, kind === 'sale' ? 'saleAskParty' : 'receiptAskParty'), lang };
}

// ---------- answers ----------

function stockAnswer(desk: Desk, lang: Lang, text: string) {
  const all = brands(desk);
  if (!all.length) return say(lang, 'stockEmpty');
  const named = brandsIn(desk, text);
  const shown = named.length ? named : all;
  const lines = shown.map((brand) => {
    const low = brand.minTon > 0 && brand.ton < brand.minTon ? say(lang, 'stockLow', { min: bags(brand.minTon * brand.perTon) }) : '';
    return say(lang, 'stockLine', { name: brand.name, bags: bags(brand.ton * brand.perTon), tons: tonsText(brand.ton) }) + low;
  });
  if (named.length) return lines.join('\n');
  const totalBags = all.reduce((acc, brand) => acc + brand.ton * brand.perTon, 0);
  const totalTon = all.reduce((acc, brand) => acc + brand.ton, 0);
  return [say(lang, 'stockHead', { bags: bags(totalBags), tons: tonsText(totalTon) }), ...lines].join('\n');
}

function salesAnswer(desk: Desk, lang: Lang, text: string) {
  const period = periodIn(text);
  const named = new Set(brandsIn(desk, text).map((brand) => brand.id));
  const rows = desk.sales.filter((row) => row.status !== 'cancelled'
    && dayKey(row.doc_date) >= period.from && dayKey(row.doc_date) <= period.to
    && (!named.size || named.has(Number(row.product_id))));
  const label = say(lang, period.key);
  if (!rows.length) return say(lang, 'salesNone', { period: label });
  const perTon = (id: number) => bagsPerTon(productOf(desk, id));
  const byBrand = new Map<number, { bags: number; sum: number }>();
  let totalBags = 0;
  let totalTon = 0;
  let paid = 0;
  let credit = 0;
  for (const row of rows) {
    const id = Number(row.product_id);
    const count = Number(row.qty_ton || 0) * perTon(id);
    const amount = Number(row.total_amount || 0);
    const item = byBrand.get(id) ?? { bags: 0, sum: 0 };
    item.bags += count;
    item.sum += amount;
    byBrand.set(id, item);
    totalBags += count;
    totalTon += Number(row.qty_ton || 0);
    if (row.debt_id) credit += amount;
    else paid += amount;
  }
  const head = say(lang, 'salesHead', {
    period: label, bags: bags(totalBags), tons: tonsText(totalTon), sum: money(paid + credit), n: rows.length, paid: money(paid), credit: money(credit),
  }) + (lang === 'tg' ? `\n${say(lang, 'salesPaid', { paid: money(paid), credit: money(credit) })}` : '');
  const lines = [...byBrand.entries()].map(([id, item]) => say(lang, 'salesLine', {
    name: String(productOf(desk, id)?.name || '—'), bags: bags(item.bags), sum: money(item.sum),
  }));
  return [head, ...lines].join('\n');
}

async function debtsAnswer(ctx: AskContext, lang: Lang, text: string) {
  const rows = withoutScenario(list(await get(ctx.token as string, '/ledger/debts')));
  const buyer = buyerIn(ctx.desk as Desk, text);
  if (buyer) {
    const own = rows.filter((row) => Number(row.buyer_id) === Number(buyer.id));
    if (!own.length) return say(lang, 'debtPersonNone', { name: String(buyer.name) });
    const total = own.reduce((acc, row) => acc + Number(row.remain_money || 0), 0);
    const lines = own.map((row) => say(lang, 'debtLine', { name: row.product_name || buyer.name, sum: money(row.remain_money), due: shortDue(row.due_at, lang) })
      + (row.is_overdue ? say(lang, 'debtLate', { d: Number(row.days_late || 0) }) : ''));
    return [say(lang, 'debtPerson', { name: String(buyer.name), sum: money(total) }), ...lines].join('\n');
  }
  if (!rows.length) return say(lang, 'debtsNone');
  const total = rows.reduce((acc, row) => acc + Number(row.remain_money || 0), 0);
  const late = rows.filter((row) => row.is_overdue);
  const sorted = [...late, ...rows.filter((row) => !row.is_overdue)];
  const lines = sorted.slice(0, 8).map((row) => say(lang, 'debtLine', { name: row.buyer_name, sum: money(row.remain_money), due: shortDue(row.due_at, lang) })
    + (row.is_overdue ? say(lang, 'debtLate', { d: Number(row.days_late || 0) }) : ''));
  return [say(lang, 'debtsHead', { n: rows.length, sum: money(total), late: late.length }), ...lines].join('\n');
}

/** Today's report as one spoken piece: sold, on credit, cash, stock left, who owes and until when. */
async function todayReport(ctx: AskContext, lang: Lang) {
  const desk = ctx.desk as Desk;
  const today = localDay();
  const rows = desk.sales.filter((row) => row.status !== 'cancelled' && dayKey(row.doc_date) === today);
  const perTon = (id: unknown) => bagsPerTon(productOf(desk, Number(id)));
  const soldBags = rows.reduce((acc, row) => acc + Number(row.qty_ton || 0) * perTon(row.product_id), 0);
  const soldTon = rows.reduce((acc, row) => acc + Number(row.qty_ton || 0), 0);
  const credit = rows.filter((row) => row.debt_id).reduce((acc, row) => acc + Number(row.total_amount || 0), 0);
  const paid = rows.filter((row) => !row.debt_id).reduce((acc, row) => acc + Number(row.total_amount || 0), 0);
  const stock = brands(desk);
  const stockBags = stock.reduce((acc, brand) => acc + Math.max(0, brand.ton) * brand.perTon, 0);
  const stockTon = stock.reduce((acc, brand) => acc + Math.max(0, brand.ton), 0);
  const debts = withoutScenario(list(await get(ctx.token as string, '/ledger/debts')));
  const late = debts.filter((row) => row.is_overdue);
  const ordered = [...late, ...debts.filter((row) => !row.is_overdue)];
  const shown = ordered.slice(0, 6);
  const parts = [
    say(lang, 'todayTitle', { date: dayText(new Date(), lang) }),
    rows.length
      ? say(lang, 'todaySold', { bags: bags(soldBags), tons: tonsText(soldTon), n: rows.length, sum: money(paid + credit) })
      : say(lang, 'todayNone'),
    credit > 0 ? say(lang, 'todayCredit', { sum: money(credit) }) : say(lang, 'todayNoCredit'),
    say(lang, 'todayCash', { sum: money(paid) }),
    say(lang, 'todayStock', { bags: bags(stockBags), tons: tonsText(stockTon) }),
  ];
  if (!shown.length) parts.push(say(lang, 'todayNoDebtors'));
  else {
    parts.push(say(lang, 'todayDebtors'));
    for (const row of shown) {
      parts.push(say(lang, 'todayDebtor', {
        name: row.buyer_name,
        sum: money(row.remain_money),
        due: shortDue(row.due_at, lang),
        late: row.is_overdue ? say(lang, 'todayDebtorLate', { d: Number(row.days_late || 0) }) : '',
      }));
    }
    if (ordered.length > shown.length) parts.push(say(lang, 'todayMore', { n: ordered.length - shown.length }));
  }
  return parts.join('\n');
}

async function reportAnswer(ctx: AskContext, lang: Lang, text: string) {
  const period = periodIn(text, /прибыл|фойда|выручк|тушум/.test(text) ? 'periodMonth' : 'periodToday');
  if (period.key === 'periodToday' && !/прибыл|фойда|выручк|тушум/.test(text)) return todayReport(ctx, lang);
  const data = await get(ctx.token as string, `/ledger/summary?from=${period.from}&to=${period.to}`);
  const rows = withoutScenario(list(data?.brands));
  const sold = rows.filter((row) => Number(row.qty_ton) > 0);
  const label = say(lang, period.key);
  if (!sold.length) return say(lang, 'reportNone', { period: label });
  const add = (field: string) => sold.reduce((acc, row) => acc + Number(row[field] || 0), 0);
  const factor = (row: Row) => Number(row.conversion_factor || 20);
  const bagsSold = sold.reduce((acc, row) => acc + Number(row.qty_ton) * factor(row), 0);
  const head = say(lang, 'reportHead', {
    period: label,
    revenue: money(add('revenue')),
    paid: money(add('paid')),
    credit: money(add('credit')),
    bags: bags(bagsSold),
    tons: tonsText(add('qty_ton')),
    n: add('sales_count'),
    profit: money(add('profit')),
  });
  const lines = sold.map((row) => say(lang, 'reportBrand', {
    name: row.product_name, bags: bags(Number(row.qty_ton) * factor(row)), revenue: money(row.revenue), profit: row.profit == null ? '—' : money(row.profit),
  }));
  const noCost = sold.filter((row) => row.avg_cost_ton == null).map((row) => row.product_name);
  const writeoff = rows.reduce((acc, row) => acc + Number(row.writeoff_ton || 0) * factor(row), 0);
  return [
    head,
    ...lines,
    noCost.length ? say(lang, 'reportNoCost', { names: noCost.join(', ') }) : '',
    writeoff > 0 ? say(lang, 'reportWriteoff', { bags: bags(writeoff) }) : '',
  ].filter(Boolean).join('\n');
}

async function receiptsAnswer(ctx: AskContext, lang: Lang) {
  const rows = withoutScenario(list(await get(ctx.token as string, '/ledger/receipts?limit=5'))).filter((row) => row.status !== 'cancelled');
  if (!rows.length) return say(lang, 'receiptsNone');
  const lines = rows.map((row) => {
    const perTon = bagsPerTon(productOf(ctx.desk as Desk, Number(row.product_id)));
    return say(lang, 'receiptLine', {
      date: lang === 'tg' && !Number.isNaN(new Date(`${String(row.doc_date).slice(0, 10)}T12:00:00`).getTime()) ? dayText(new Date(`${String(row.doc_date).slice(0, 10)}T12:00:00`), lang) : String(row.doc_date).slice(0, 10),
      name: row.product_name,
      bags: bags(Number(row.qty_ton) * perTon),
      supplier: row.supplier_name,
      price: money(Number(row.unit_price_ton || 0) / perTon),
    });
  });
  return [say(lang, 'receiptsHead'), ...lines].join('\n');
}

function loadersAnswer(desk: Desk, lang: Lang) {
  const rows = desk.productivity.length ? desk.productivity : desk.loaders;
  if (!rows.length) return say(lang, 'loadersNone');
  const lines = rows.slice(0, 8).map((row) => say(lang, 'loaderLine', {
    name: row.loader_name || row.full_name || row.name || '—',
    tons: tonsText(row.total_tons ?? row.tons_moved ?? 0),
    sum: money(row.total_earnings ?? row.earnings ?? 0),
  }));
  return [say(lang, 'loadersHead'), ...lines].join('\n');
}

/** Short warnings: low or negative stock, overdue and old debts, brands without a purchase price. */
export function hints(desk: Desk, lang: Lang, boss: boolean) {
  const items: string[] = [];
  for (const brand of brands(desk)) {
    if (brand.ton < 0) items.push(say(lang, 'hintNegative', { name: brand.name, bags: bags(brand.ton * brand.perTon) }));
    else if (brand.minTon > 0 && brand.ton < brand.minTon) {
      items.push(say(lang, 'hintLow', { name: brand.name, bags: bags(brand.ton * brand.perTon), min: bags(brand.minTon * brand.perTon) }));
    }
  }
  if (boss) {
    const debts = desk.openDebts.length ? desk.openDebts : desk.overdue;
    const now = Date.now();
    const late = debts.filter((row) => new Date(String(row.due_at)).getTime() < now);
    if (late.length) {
      const oldest = late.slice().sort((a, b) => String(a.due_at).localeCompare(String(b.due_at)))[0];
      const days = Math.max(0, Math.floor((now - new Date(String(oldest.due_at)).getTime()) / 86400000));
      const owed = late.reduce((acc, row) => acc + debtLeft(row), 0);
      const who = oldest.buyer_name || desk.buyers.find((row) => Number(row.id) === Number(oldest.buyer_id))?.name || '—';
      items.push(say(lang, 'hintOverdue', { n: late.length, sum: money(owed), name: who, d: days }));
    }
    const old = debts.filter((row) => now - new Date(String(row.created_at || row.due_at)).getTime() > 30 * 86400000);
    if (old.length) items.push(say(lang, 'hintOld', { n: old.length }));
    const priced = new Set(desk.costs.filter((row) => row.avg_cost_ton != null).map((row) => Number(row.product_id)));
    const noCost = brands(desk).filter((brand) => brand.ton > 0 && !priced.has(brand.id)).map((brand) => brand.name);
    if (desk.costs.length && noCost.length) items.push(say(lang, 'hintNoCost', { names: noCost.join(', ') }));
  }
  if (!items.length) return say(lang, 'hintsNone');
  const text = [say(lang, 'hintsHead'), ...items.map((item) => `— ${item}`)].join('\n');
  // The opening panel shows this text directly, so brand names are already Tajik here.
  return lang === 'tg' ? tajikAnswer(desk, text) : text;
}

const intents = {
  greet: /^(ассалом|салом|салам|привет|здравств|ердамчи|йордамчи|добрый)[а-я]*([\s,.!?]+(алайкум|алейкум|ердамчи|день|утро|вечер)[а-я]*)?[\s,.!?]*$/,
  help: /что ты умеешь|что умеешь|помощь|помоги|как пользоваться|нима қила олас|нималар қила|ердам бер/,
  hints: /подсказ|совет|что важно|на что обрат|внимани|маслаҳат|маслахат|нима муҳим|эътибор|огоҳ/,
  debts: /долг|долж|задолж|қарз|карз|насия/,
  receipts: /приход|привез|поступ|поставщ|закуп|кирим|келди|келган|олиб кел|етказиб/,
  report: /отчет|выручк|прибыл|доход|итог|ҳисобот|хисобот|фойда|даромад|тушум|касса/,
  loaders: /грузчик|юкчи|ҳаммол|хаммол/,
  sales: /прода|продан|сотув|савдо|сотил|сотди|сотганмиз/,
  stock: /остат|склад|цемент|семент|марк|мешк|сколько|тонн|осталось|есть ли|қолдиқ|колдик|омбор|қоп|коп|нечта|қанча|канча|борми|қолди|колди/,
};

export type Intent = 'greet' | 'help' | 'sale' | 'receiptWrite' | 'hints' | 'debts' | 'receipts' | 'report' | 'loaders' | 'sales' | 'stock' | 'offTopic';

/** What the question is about. A typed sale or receipt write wins over every question topic. */
export function intentOf(desk: Desk | null, question: string, lang: Lang = 'ru'): Intent {
  const text = lang === 'tg' ? tajikInput(desk, question).text : readQuestion(desk, question);
  if (intents.greet.test(text)) return 'greet';
  if (intents.help.test(text)) return 'help';
  if (desk && parseSale(desk, question, lang) !== null) return 'sale';
  if (desk && parseReceipt(desk, question, lang) !== null) return 'receiptWrite';
  for (const name of ['hints', 'debts', 'receipts', 'report', 'loaders', 'sales', 'stock'] as const) {
    if (intents[name].test(text)) return name;
  }
  return desk && (brandsIn(desk, text).length || makersIn(text).length) ? 'stock' : 'offTopic';
}

/** Answer one question. Everything comes from the loaded desk or a fresh API call; nothing is written. */
export async function ask(ctx: AskContext, question: string, forced?: Lang): Promise<Reply> {
  const lang = forced ?? language(question, ctx.uiLang);
  const read: Lang = ctx.uiLang === 'tg' ? 'tg' : 'ru';
  const text = read === 'tg' ? tajikInput(ctx.desk, question).text : readQuestion(ctx.desk, question);
  const reply = (body: string, draft?: LedgerDraft): Reply => ({ text: lang === 'tg' ? tajikAnswer(ctx.desk, body) : body, lang, draft });
  const intent = intentOf(ctx.desk, question, read);
  if (intent === 'greet') return reply(ctx.desk ? `${say(lang, 'welcome')}\n\n${hints(ctx.desk, lang, ctx.boss)}` : say(lang, 'welcome'));
  if (intent === 'help') return reply(say(lang, 'help'));
  if (intent === 'offTopic') return reply(say(lang, 'offTopic'));
  if (!ctx.token) return reply(say(lang, 'signedOut'));
  if (!ctx.desk) return reply(say(lang, 'loading'));
  const desk = ctx.desk;

  const absent = ['sale', 'receiptWrite', 'stock', 'sales'].includes(intent) ? absentMaker(desk, text) : undefined;
  if (absent && !(intent === 'receiptWrite' && !ctx.boss)) {
    return reply(say(lang, 'brandAbsent', { brand: makerName(absent), names: brandNames(brands(desk)) || '—' }));
  }

  if (intent === 'sale') {
    const sale = parseSale(desk, question, read === 'tg' ? 'tg' : lang);
    if (sale === null) return reply(say(lang, 'offTopic'));
    if (typeof sale === 'string') {
      const failed = failReply(lang, 'sale', sale, desk, read === 'tg' && lang !== 'tg' ? tajikInput(desk, question).text : question);
      return lang === 'tg' ? { ...failed, text: tajikAnswer(desk, failed.text) } : failed;
    }
    return draftReply(lang, 'sale', sale);
  }

  if (intent === 'receiptWrite') {
    if (!ctx.boss) return reply(say(lang, 'bossOnly'));
    const receipt = parseReceipt(desk, question, read === 'tg' ? 'tg' : lang);
    if (receipt === null) return reply(await receiptsAnswer(ctx, lang));
    if (typeof receipt === 'string') {
      const failed = failReply(lang, 'receipt', receipt, desk, read === 'tg' && lang !== 'tg' ? tajikInput(desk, question).text : question);
      return lang === 'tg' ? { ...failed, text: tajikAnswer(desk, failed.text) } : failed;
    }
    return draftReply(lang, 'receipt', receipt);
  }

  const bossOnly = (run: () => Promise<string> | string) => (ctx.boss ? run() : say(lang, 'bossOnly'));
  try {
    switch (intent) {
      case 'hints': return reply(hints(desk, lang, ctx.boss));
      case 'debts': return reply(await bossOnly(() => debtsAnswer(ctx, lang, text)));
      case 'receipts': return reply(await bossOnly(() => receiptsAnswer(ctx, lang)));
      case 'report': return reply(await bossOnly(() => reportAnswer(ctx, lang, text)));
      case 'loaders': return reply(await bossOnly(() => loadersAnswer(desk, lang)));
      case 'sales': return reply(salesAnswer(desk, lang, text));
      default: return reply(stockAnswer(desk, lang, text));
    }
  } catch (err) {
    return reply(say(lang, 'failed', { error: err instanceof Error ? err.message : '' }));
  }
}

/** Plain-text day report that the boss can send to the team. */
export async function teamReport(ctx: AskContext, lang: Lang) {
  if (!ctx.desk || !ctx.token) return say(lang, 'loading');
  const text = [await todayReport(ctx, lang), stockAnswer(ctx.desk, lang, ''), hints(ctx.desk, lang, ctx.boss)].join('\n\n');
  return lang === 'tg' ? tajikAnswer(ctx.desk, text) : text;
}

// ---------- voice ----------

const uzOnes = ['нол', 'бир', 'икки', 'уч', 'тўрт', 'беш', 'олти', 'етти', 'саккиз', 'тўққиз'];
const uzTens = ['', 'ўн', 'йигирма', 'ўттиз', 'қирқ', 'эллик', 'олтмиш', 'етмиш', 'саксон', 'тўқсон'];

function uzNumber(value: number): string {
  const n = Math.floor(Math.abs(value));
  if (n < 10) return uzOnes[n];
  if (n < 100) return [uzTens[Math.floor(n / 10)], n % 10 ? uzOnes[n % 10] : ''].filter(Boolean).join(' ');
  if (n < 1000) return [n < 200 ? 'юз' : `${uzOnes[Math.floor(n / 100)]} юз`, n % 100 ? uzNumber(n % 100) : ''].filter(Boolean).join(' ');
  if (n < 1000000) return [`${uzNumber(Math.floor(n / 1000))} минг`, n % 1000 ? uzNumber(n % 1000) : ''].filter(Boolean).join(' ');
  return [`${uzNumber(Math.floor(n / 1000000))} миллион`, n % 1000000 ? uzNumber(n % 1000000) : ''].filter(Boolean).join(' ');
}

function uzOrdinal(value: number) {
  const word = uzNumber(value);
  return /[аеиоуў]$/.test(word) ? `${word}нчи` : `${word}инчи`;
}

const fractionParts = ['', 'ўндан', 'юздан', 'мингдан'];

/** Uzbek Cyrillic for speech: dates, hours, sums and tons become Uzbek words, line breaks become pauses. */
export function spokenUzbek(text: string) {
  return text
    .replace(new RegExp(`(\\d{1,2})-(${uzMonths.join('|')})`, 'g'), (_all, day: string, month: string) => `${uzOrdinal(Number(day))} ${month}`)
    .replace(/(\d{1,2}):(\d{2})/g, (_all, hour: string, minute: string) => (Number(minute) ? `${uzNumber(Number(hour))} ${uzNumber(Number(minute))}` : uzNumber(Number(hour))))
    .replace(/(\d)\s*т(?=[\s.,)!?:]|$)/g, '$1 тонна')
    .replace(/([a-zа-яўқғҳ])(\d)/gi, '$1 $2')
    .replace(/(\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d+)(?:[.,](\d+))?/g, (_all, whole: string, frac?: string) => {
      const head = uzNumber(Number(whole.replace(/[ \u00a0\u202f]/g, '')));
      const tail = frac ? frac.replace(/0+$/, '') : '';
      if (!tail) return head;
      return `${head} бутун ${fractionParts[Math.min(tail.length, 3)]} ${uzNumber(Number(tail.slice(0, 3)))}`;
    })
    .replace(/[—–·]/g, ',')
    .replace(/[()«»]/g, '')
    .replace(/\n+/g, '. ')
    .replace(/\.\s*\./g, '.')
    .replace(/:\s*\./g, ':')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

const cyrLatin: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', ғ: "g'", д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', қ: 'q',
  л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ў: "o'", ф: 'f', х: 'x', ҳ: 'h', ц: 'ts',
  ч: 'ch', ш: 'sh', ъ: "'", ь: '', э: 'e', ю: 'yu', я: 'ya', ы: 'i', щ: 'sh',
};

/** Latin spelling for the Uzbek neural voice, which reads Latin script. */
export function uzLatin(text: string) {
  return text.replace(/[а-яёўқғҳ]/gi, (ch, offset: number, all: string) => {
    const lower = ch.toLowerCase();
    let out = cyrLatin[lower] ?? ch;
    if (lower === 'е' && (offset === 0 || /[\s.,!?«(—-]/.test(all[offset - 1]))) out = 'ye';
    return ch === lower ? out : out.charAt(0).toUpperCase() + out.slice(1);
  });
}
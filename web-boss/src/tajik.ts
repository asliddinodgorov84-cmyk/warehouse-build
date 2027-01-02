import type { Key } from './i18n';
import { uzbekChosen, uzbekError } from './uzbek';

/** Tajik (Cyrillic) interface. A missing key falls back to Russian. */
export const tg: Partial<Record<Key, string>> = {
  brand: 'Анбор',
  brandSub: 'Анбори семент',
  login: 'Номи корбар',
  password: 'Рамз',
  showPassword: 'Рамзро нишон додан',
  hidePassword: 'Рамзро пинҳон кардан',
  serverWaking: 'Сервер ба кор омода мешавад…',
  signIn: 'Ворид шудан',
  signingIn: 'Воридшавӣ…',
  signInTitle: 'Воридшавӣ ба барнома',
  signInHint: 'Боқимонда, фурӯш, насия ва ҳисобот.',
  loginFailed: 'Номи корбар ё рамз нодуруст аст',
  forgotPassword: 'Барои барқарор кардани рамз ба роҳбар муроҷиат кунед',
  logout: 'Хуруҷ',
  loading: 'Маълумоти анбор омода мешавад…',
  updating: 'Навсозӣ…',
  refresh: 'Нав кардан',
  roleBoss: 'Роҳбар',
  roleSeller: 'Фурӯшанда',
  themeLight: 'Равшан',
  themeDark: 'Торик',
  language: 'Забон',
  theme: 'Мавзӯъ',
  skipIntro: 'Гузаштан аз муқаддима',
  skipLogo: 'Гузаштан',
  menu: 'Феҳрист',

  navOverview: 'Хулоса',
  navStock: 'Боқимонда',
  navReceipts: 'Воридот',
  navSales: 'Фурӯш',
  navDebts: 'Насия',
  navReports: 'Ҳисобот',
  navWriteoffs: 'Аз ҳисоб баровардан',
  navInventory: 'Санҷиши анбор',
  navClients: 'Мизоҷон',
  navLoaders: 'Боркашон',

  hello: 'Ассалому алайкум, {name}',
  today: 'Имрӯз',
  cashToday: 'Хазинаи имрӯз',
  cashHint: 'фурӯши пардохтшуда: {n}',
  cashNone: 'имрӯз пардохт нашудааст',
  stockTotal: 'Боқимондаи семент',
  stockHint: 'марка: {n}',
  stockNone: 'маълумоти боқимонда нест',
  debtsTotal: 'Насияи мизоҷон',
  debtsHint: 'пардохтнашуда: {n}, мӯҳлаташ гузашта: {late}',
  debtsNone: 'насияи пардохтнашуда нест',
  weekChart: 'Фурӯш дар ҳафт рӯз, халта',
  soldToday: 'Имрӯз фурӯхта шуд',
  noSalesToday: 'Имрӯз фурӯш нест',
  overdue: 'Мӯҳлат гузаштааст',
  noOverdue: 'Насияе, ки мӯҳлаташ гузашта бошад, нест',
  lowStockTitle: 'Боқимонда аз ҳадди ақал камтар аст',

  brandCol: 'Марка',
  bags: 'халта',
  bagsLong: 'Халта',
  tons: 'тонна',
  tonsLong: 'Тонна',
  minimum: 'Ҳадди ақал',
  status: 'Ҳолат',
  low: 'Кам',
  ok: 'Дар меъёр',
  bagWeight: 'Вазни халта, кг',
  addBrand: 'Илова кардани марка',
  brandName: 'Номи марка, масалан М400',
  minBags: 'Ҳадди ақал, халта',
  save: 'Сабт кардан',
  cancel: 'Бекор кардан',
  saved: 'Сабт шуд',
  avgCost: 'Нархи миёнаи хариди халта',
  stockValue: 'Арзиши боқимонда',
  noBrands: 'Ҳоло ягон марка нест. Маркаи аввалро илова кунед.',

  newReceipt: 'Воридоти нав',
  supplier: 'Таъминкунанда',
  supplierNew: 'Таъминкунандаи нав — номашро нависед',
  pickSupplier: 'Таъминкунандаро интихоб кунед',
  qty: 'Миқдор',
  unit: 'Воҳид',
  pricePerBag: 'Нархи як халта',
  pricePerTon: 'Нархи як тонна',
  priceBuyBag: 'Нархи хариди як халта',
  date: 'Сана',
  notes: 'Эзоҳ',
  total: 'Маблағ',
  receiptsList: 'Воридоти охирин',
  noReceipts: 'Ҳоло воридот нест',
  pickBrand: 'Маркаро интихоб кунед',

  newSale: 'Фурӯши нав',
  buyer: 'Харидор',
  buyerNew: 'Харидори нав — номашро нависед',
  pickBuyer: 'Харидорро интихоб кунед',
  phone: 'Телефон',
  payment: 'Пардохт',
  paid: 'Пардохт шуд',
  credit: 'Насия',
  promised: 'Ваъдаи баргардонидан',
  salesList: 'Фурӯшҳои охирин',
  noSales: 'Ҳоло фурӯш нест',
  inStock: 'Дар анбор: {n}',
  notEnough: 'Дар анбор кам аст',
  required: 'Ҳама ҷойҳоро пур кунед',

  debtsTitle: 'Насияи мизоҷон',
  debtLeft: 'Боқимонда',
  debtTaken: 'Гирифтааст',
  due: 'Мӯҳлат',
  noDue: 'мӯҳлат нишон дода нашудааст',
  payDebt: 'Пардохтро қабул кардан',
  payAmount: 'Маблағи пардохт',
  payReason: 'Эзоҳ ба пардохт',
  noDebts: 'Насияи пардохтнашуда нест',
  oldDebt: 'насияи кӯҳна',
  daysLate: '{n} рӯз аз мӯҳлат гузаштааст',
  whoOwes: 'Кӣ чӣ қадар насия дорад',
  changeDue: 'Мӯҳлатро тағйир додан',
  method: 'Тарзи пардохт',
  cash: 'Нақд',
  card: 'Корт',
  transfer: 'Интиқол',
  payDefaultReason: 'Пардохти насия',
  dueDefaultReason: 'Мизоҷ ваъда дод, ки дертар бармегардонад',
  margin: 'Илова бар нарх',
  perBag: 'барои як халта',
  noReport: 'Дар ин давра фурӯш нест',

  reportsTitle: 'Ҳисобот',
  day: 'Рӯз',
  month: 'Моҳ',
  revenue: 'Даромад',
  cost: 'Арзиши аслӣ',
  profit: 'Фоида',
  soldQty: 'Фурӯхта шуд',
  paidPart: 'Пардохт шуд',
  creditPart: 'Насия',
  writtenOff: 'Аз ҳисоб баромад',
  profitByBrand: 'Фоида аз рӯи марка',
  salesCount: 'Шумораи фурӯш',
  noCostWarn: 'Нархи харид нест — фоидаи ин марка ҳисоб нашуд',
  costNote: 'Арзиши аслӣ = нархи миёнаи хариди марка × фурӯхташуда.',

  writeoffsTitle: 'Аз ҳисоб баровардани мол',
  newWriteoff: 'Молро аз ҳисоб баровардан',
  reason: 'Сабаб',
  reasonTorn: 'Дарид',
  reasonWet: 'Нам кашид',
  reasonHard: 'Сахт шуд',
  reasonOther: 'Дигар',
  reasonText: 'Сабабро нависед',
  writeoffsList: 'Молҳои охирини аз ҳисоб баровардашуда',
  noWriteoffs: 'Ҳоло чизе аз ҳисоб бароварда нашудааст',

  inventoryTitle: 'Санҷиши анбор',
  inventoryHint: 'Халтаҳои анборро шуморед ва миқдори воқеиро нависед. Барнома фарқи онро аз ҳисоб нишон медиҳад.',
  bookQty: 'Аз рӯи ҳисоб',
  actualQty: 'Миқдори воқеӣ',
  diff: 'Фарқ',
  checkDiff: 'Шумораро сабт кардан',
  applyDiff: 'Ҳисобро ислоҳ кардан',
  applied: 'ҳисоб ислоҳ шуд',
  noDiff: 'фарқ нест',
  inventoryList: 'Санҷишҳои охирин',
  noInventory: 'Ҳоло санҷиш нест',

  clientsTitle: 'Мизоҷон',
  search: 'Ҷустуҷӯ',
  clientCard: 'Варақаи мизоҷ',
  purchases: 'Харидҳо',
  debtsHistory: 'Насия',
  payments: 'Пардохтҳо',
  totalBought: 'Ҳамагӣ харидааст',
  totalDebt: 'Насияи ҳозира',
  back: 'Бозгашт',
  noClients: 'Ҳоло мизоҷ нест',
  noHistory: 'Ҳоло таърих нест',

  alertsTitle: 'Огоҳиномаҳо',
  alertLow: '{name}: {left} мондааст, ҳадди ақал {min}',
  noAlerts: 'Огоҳиномаи нав нест',
  markSeen: 'Хонда шуд',
  dailyReportTitle: 'Ҳисоботи рӯз',
  openDayReport: 'Кушодани ҳисобот',
  settingsTitle: 'Танзимот',
  settingsDailyHint: 'Ҳар рӯз дар ҳамин вақт ҷамъбасти рӯз меояд: фурӯш, хазина ва мизоҷони насиядор.',
  settingsDailyTime: 'Вақти ҳисоботи рӯз',
  settingsDailyTz: 'Минтақаи вақт: {tz} (Душанбе)',
  settingsSaved: 'Танзимот сабт шуд',
  exportCsv: 'CSV',
  exportExcel: 'Excel',
  printReceipt: 'Чопи чек',
  close: 'Пӯшидан',
  receiptSale: 'Чеки фурӯш',
  receiptPay: 'Чеки пардохти насия',
  staffTitle: 'Фурӯшандагон',
  staffHint: 'Ҳар як фурӯшанда номи корбар ва рамзи худро дорад. Рамз бояд на камтар аз 8 аломат бошад.',
  staffUser: 'Номи корбар',
  staffName: 'Ном',
  staffPassword: 'Рамз',
  staffAdd: 'Фурӯшандаро илова кардан',
  staffAdded: 'Фурӯшанда илова шуд',
  auditTitle: 'Дафтари тағйирот',
  auditEmpty: 'Ҳоло сабт нест',
  auditStaff: 'Фурӯшанда илова шуд',
  auditSalePrice: 'Нархи фурӯш сабт шуд',
  auditReceiptPrice: 'Нархи воридот сабт шуд',
  auditWriteoff: 'Мол аз ҳисоб бароварда шуд',
  auditInventory: 'Санҷиши анбор',
  auditDebtDue: 'Мӯҳлати насия тағйир ёфт',
  auditBrandCreate: 'Марка илова шуд',
  auditBrandUpdate: 'Марка тағйир ёфт',
  auditBrandHidden: 'Марка пинҳон карда шуд',
  auditBrandDeleted: 'Марка нест карда шуд',
  brandsTitle: 'Маркаҳо',
  brandsHint: 'Ном бо се забон ва нархи фурӯш. Агар нарх холӣ бошад, фурӯшанда худаш менависад.',
  brandNameRu: 'Ном ба русӣ',
  brandNameUz: 'Ном ба ӯзбекӣ',
  brandNameTg: 'Ном ба тоҷикӣ',
  brandPrice: 'Нархи фурӯши як халта',
  brandHidden: 'Пинҳон',
  brandHide: 'Пинҳон кардан',
  brandShow: 'Нишон додан',
  brandRemove: 'Бардоштан',
  brandSaved: 'Марка сабт шуд',
  brandRemoved: 'Марка бардошта шуд',
  brandHiddenDone: 'Марка пинҳон шуд, таърих монд',

  loadersTitle: 'Боркашон',
  loadersMonth: 'Кор дар ҳамин моҳ',
  personName: 'Ном',
  hours: 'Соат',
  noLoaders: 'Ҳоло боркаши коркунанда нест',
  shifts: 'баст',
  earned: 'Музди кор',

  reasonPrompt: 'Сабабро нависед (на камтар аз 3 аломат)',
  error: 'Хато',
  sum: 'сум',
  confirm: 'Тасдиқ',

  assistName: 'Ёрдамчӣ',
  assistClose: 'Пӯшидан',
  assistAsk: 'Савол диҳед ё фурӯшу воридотро нависед',
  assistSend: 'Фиристодан',
  assistVoice: 'Микрофон',
  assistListening: 'Гӯш мекунам…',
  assistMicStart: 'Фаъол кардани микрофон',
  assistMicStop: 'Хомӯш кардани микрофон',
  assistMicDenied: 'Барои истифодаи микрофон иҷозат дода нашудааст. Лутфан, дар танзимоти браузер иҷозат диҳед.',
  assistMicLang: 'Браузер гуфторро бо ин забон намефаҳмад. Лутфан, саволро нависед.',
  assistNoSpeech: 'Чизе нашунидам. Микрофонро пахш карда, боз як бор гӯед.',
  assistMicError: 'Микрофон кор накард. Лутфан, саволро нависед.',
  assistSaveFailed: 'Сабт нашуд. Лутфан, боз як бор кӯшиш кунед.',
  voiceOff: 'Овозро хомӯш кунед',
  voiceOn: 'Фаъол кардани овоз',
  assistReport: 'Ҳисоботро ба ҳамкорон фиристодан',
  assistReportSent: 'Ҳисобот фиристода шуд.',
  assistReportFailed: 'Ҳисобот фиристода нашуд.',
  assistNoVoice: 'Савол додан бо овоз танҳо дар Chrome ва Edge кор мекунад. Саволро навиштан ҳам мумкин аст.',
  assistSaleTitle: 'Фурӯшро сабт кунам?',
  assistReceiptTitle: 'Воридотро сабт кунам?',
  assistNewParty: 'Нав аст — пас аз тасдиқ илова мешавад',
  assistPickPay: 'Интихоб кунед: пардохт шуд ё насия',
  tapToday: 'Ҳисоботи имрӯз',
  tapStock: 'Боқимонда',
  tapSales: 'Фурӯши имрӯз',
  tapDebts: 'Насия',
  tapReport: 'Ҳисоботи моҳ',
  tapLoaders: 'Боркашон',
  tapHints: 'Маслиҳатҳо',
  installApp: 'Насби барнома',
  installIosHint: '«Мубодила»-ро, баъд «Ба экрани асосӣ»-ро пахш кунед.',
  installClose: 'Фаҳмидам',
  installTitle: '«Анбор»-ро ба телефон насб кунед',
  installLead: 'Камераи телефонро ба рамзи QR нигаронед. Сайт кушода мешавад ва онро чун барнома ба экрани асосӣ гузоштан мумкин аст.',
  installLink: 'Пайванди сайт',
  installCopy: 'Аз пайванд нусха бардоштан',
  installCopied: 'Аз пайванд нусха бардошта шуд',
  installAndroid: 'Android',
  installAndroidSteps: 'Пайвандро дар Chrome кушоед ва «Насби барнома»-ро пахш кунед. Агар тугма набошад: феҳрист ⋮ → «Илова ба экрани асосӣ».',
  installIphone: 'iPhone',
  installIphoneSteps: 'Пайвандро дар Safari кушоед, «Мубодила»-ро, баъд «Ба экрани асосӣ»-ро пахш кунед.',
  installOpen: 'Кушодани сайт',
};

/** The choice saved by prefs.tsx, for code that runs outside React hooks. */
export function tajikChosen() {
  try {
    return localStorage.getItem('wh_lang') === 'tg';
  } catch {
    return false;
  }
}

type Rule = [RegExp, string];

const errorRules: Rule[] = [
  [/^нужен вход$|^unauthorized$/i, 'Ба барнома ворид шавед'],
  [/^нет доступа$|^forbidden$/i, 'Дастрасӣ нест'],
  [/^укажите причину/, 'Сабаби ислоҳ ё нест карданро нависед (на камтар аз 3 аломат)'],
  [/^недостаточно остатка: (?:есть )?(-?[\d.]+) т$/, 'Боқимонда кам аст: $1 тонна ҳаст'],
  [/^недостаточно остатка|^not enough stock/, 'Боқимонда кам аст'],
  [/^время в формате/, 'Вақтро дар шакли соат:дақиқа нависед, масалан 18:00'],
  [/^invalid username or password$/, 'Номи корбар ё рамз нодуруст аст'],
  [/^payment exceeds debt amount$/, 'Пардохт аз маблағи насия зиёд аст'],
  [/^debt is already closed/, 'Ин насия аллакай пӯшида ё аз ҳисоб бароварда шудааст'],
  [/due_at is required/, 'Мӯҳлати баргардониданро нишон диҳед'],
  [/due_at (?:format|must)/, 'Мӯҳлат нодуруст аст'],
  [/(?:doc_date|work_date) format|^(?:doc_date|from|to) must be/, 'Сана нодуруст аст'],
  [/reason \(3\+ characters\)/, 'Марка, миқдор ва сабабро (на камтар аз 3 аломат) нишон диҳед'],
  [/^(?:name, bag_kg|min_bags|product_id and actual_ton)/, 'Майдонҳоро дуруст пур кунед'],
  [/^invalid brand$/, 'Марка нодуруст аст'],
  [/^name_ru is required$/, 'Номи маркаро нависед'],
  [/^sale_price_bag must be >= 0$/, 'Нарх нодуруст аст'],
  [/^у марки ещё есть остаток$/, 'Марка ҳанӯз боқимонда дорад'],
  [/^brand is hidden$/, 'Марка пинҳон аст'],
  [/^username, full name and a password of 8\+ characters are required$/, 'Номи корбар, ном ва рамзро нависед (рамз на камтар аз 8 аломат)'],
  [/^username is reserved$/, 'Ин номи корбар банд аст, номи дигар интихоб кунед'],
  [/^username already exists$/, 'Ин номи корбар аллакай ҳаст'],
  [/^(?:bad json|invalid request body|validation failed|invalid (?:id|buyer_id|product_id|loader id)|bad request)$|validation for/i, 'Маълумот нодуруст аст'],
  [/duplicate key|unique constraint/i, 'Чунин сабт аллакай ҳаст'],
  [/not found$/i, 'Сабт ёфт нашуд'],
  [/^(?:service unavailable|bad gateway)$/i, 'Сервер ҳоло дастрас нест'],
  [/^request timeout$|timeout|gateway/i, 'Сервер сари вақт ҷавоб надод'],
  [/^internal server error$|^SQLSTATE|ERROR:/i, 'Хатои сервер'],
    [/failed to fetch|load failed|networkerror|network request failed/i, 'Бо сервер алоқа нест'],
  [/^слишком длинный текст$|^text is required/, 'Матн хеле дароз ё холӣ аст'],
  [/^report was not delivered$/, 'Ҳисобот фиристода нашуд'],
];

/** Server and browser errors in Tajik; an unknown message stays as it came. */
export function tajikError(message: string) {
  const text = message.trim();
  for (const [rule, out] of errorRules) {
    if (!rule.test(text)) continue;
    const shown = out.includes('$') ? text.replace(rule, out) : out;
    return tajikShownText(shown);
  }
  return message;
}

/** Error text for the current interface language. */
export function shownError(message: string) {
  if (tajikChosen()) return tajikError(message);
  if (uzbekChosen()) return uzbekError(message);
  return message;
}

/** Built-in account names; a person's own name is kept. */
export function tajikAccount(name: string) {
  if (name === 'Руководитель') return tg.roleBoss!;
  if (name === 'Продавец') return tg.roleSeller!;
  return name;
}

// Same wording as internal/service/push_tajik.go.
const noticeRules: Rule[] = [
  [/^Остаток ниже минимума$/, 'Боқимонда аз ҳадди ақал камтар аст'],
  [/^(.+): осталось (-?[\d.]+) мешк\. \((-?[\d.]+) т\), минимум (-?[\d.]+) мешк\.$/, '$1: $2 халта ($3 тонна) мондааст, ҳадди ақал $4 халта.'],
  [/^Отчёт за день$/, 'Ҳисоботи рӯз'],
  [/^Отчёт за (.+)\.$/, 'Ҳисоботи $1.'],
  [/^Сегодня продаж не было\.$/, 'Имрӯз фурӯш набуд.'],
  [/^Продано (.+) мешк\. на (.+) сум \((\d+) продаж\)\.$/, '$1 халта ба $2 сум фурӯхта шуд ($3 фурӯш).'],
  [/^В кассе (.+) сум\.$/, 'Дар хазина $1 сум.'],
  [/^В долг сегодня (.+) сум\.$/, 'Имрӯз ба насия $1 сум фурӯхта шуд.'],
  [/^Открытых должников нет\.$/, 'Ҳеҷ кас қарздор нест.'],
  [/^Кто остался должен:$/, 'Қарздорон:'],
  [/^… и ещё (\d+)\.$/, '… ва боз $1.'],
  [/^Оператору: срок долга наступил$/, 'Ба оператор: мӯҳлати насия расид'],
  [/^Покупатель: (.*)$/, 'Харидор: $1'],
  [/^Сумма: ([\d.]+) т \((.*)\)$/, 'Миқдор: $1 тонна ($2)'],
  [/^Срок: (.*)$/, 'Мӯҳлат: $1'],
];

const noticeMonths = ['январ', 'феврал', 'март', 'апрел', 'май', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр'];

/** Dates, the ton abbreviation and the stored brand word, as a Tajik reader sees them. */
export function tajikShownText(text: string) {
  return text
    .replace(/\b(\d{2})\.(\d{2})\.(\d{4})\b/g, (_, day, month, year) => `${Number(day)} ${noticeMonths[Number(month) - 1]} ${year}`)
    .replace(/\b(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::\d{2})?)?\b/g, (_, _year, month, day, hour, minute) => {
      const shown = `${Number(day)} ${noticeMonths[Number(month) - 1]}`;
      return hour ? `${shown}, соати ${Number(hour)}:${minute}` : shown;
    })
    .replace(/(-?\d+)\.(\d+)\s*(?:тонна|т)(?=$|[^0-9A-Za-zА-Яа-яЁё])/g, (_, whole, frac) => {
      const trimmed = String(frac).replace(/0+$/, '');
      return `${trimmed ? `${whole},${trimmed}` : whole} тонна`;
    })
    .replace(/(^|\s)[Цц]емент(?=\s|$)/g, '$1Сементи');
}

/** A notice the server stored in Russian, shown in Tajik line by line. */
export function tajikNotice(text: string) {
  return tajikShownText(text.split('\n').map((line) => {
    const rule = noticeRules.find(([pattern]) => pattern.test(line));
    return rule ? line.replace(rule[0], rule[1]) : line;
  }).join('\n'));
}

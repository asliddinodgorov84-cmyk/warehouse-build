/** Uzbek readers see server errors and stored Russian notices in Uzbek. */

function uzChosen() {
  try {
    return localStorage.getItem('wh_lang') === 'uz';
  } catch {
    return false;
  }
}

type Rule = [RegExp, string];

const errorRules: Rule[] = [
  [/^нужен вход$|^unauthorized$/i, 'Дастурга киринг'],
  [/^нет доступа$|^forbidden$/i, 'Рухсат йўқ'],
  [/^укажите причину/, 'Сабабни ёзинг (камида 3 белги)'],
  [/^недостаточно остатка: (?:есть )?(-?[\d.]+) т$/, 'Қолдиқ етарли эмас: $1 тонна бор'],
  [/^недостаточно остатка|^not enough stock/, 'Қолдиқ етарли эмас'],
  [/^время в формате/, 'Вақтни соат:дақиқа кўринишида ёзинг, масалан 18:00'],
  [/^invalid username or password$/, 'Логин ёки парол нотўғри'],
  [/^payment exceeds debt amount$/, 'Тўлов қарз суммасидан катта'],
  [/^debt is already closed/, 'Бу қарз аллақачон ёпилган'],
  [/due_at is required/, 'Қайтариш муддатини кўрсатинг'],
  [/due_at (?:format|must)/, 'Муддат нотўғри'],
  [/(?:doc_date|work_date) format|^(?:doc_date|from|to) must be/, 'Сана нотўғри'],
  [/reason \(3\+ characters\)/, 'Марка, миқдор ва сабабни ёзинг (камида 3 белги)'],
  [/^(?:name, bag_kg|min_bags|product_id and actual_ton|name_ru)/, 'Майдонларни тўғри тўлдиринг'],
  [/^sale_price_bag/, 'Нарх нотўғри'],
  [/^у марки ещё есть остаток$/, 'Маркада ҳали қолдиқ бор'],
  [/^brand is hidden$/, 'Марка яширилган'],
  [/^invalid brand$/, 'Марка нотўғри'],
  [/^username, full name and a password of 8\+ characters are required$/, 'Логин, исм ва камида 8 белгили парол керак'],
  [/^username is reserved$/, 'Бу логин банд, бошқасини танланг'],
  [/^username already exists$/, 'Бу логин аллақачон бор'],
  [/^(?:bad json|invalid request body|validation failed|invalid (?:id|buyer_id|product_id|loader id)|bad request)$|validation for/i, 'Маълумот нотўғри'],
  [/duplicate key|unique constraint/i, 'Бундай ёзув аллақачон бор'],
  [/not found$/i, 'Ёзув топилмади'],
  [/^(?:service unavailable|bad gateway)$/i, 'Сервер ҳозир ишламаяпти'],
  [/^request timeout$|timeout|gateway/i, 'Сервер ўз вақтида жавоб бермади'],
  [/^internal server error$|^SQLSTATE|ERROR:/i, 'Сервер хатоси'],
  [/failed to fetch|load failed|networkerror|network request failed/i, 'Сервер билан алоқа йўқ'],
  [/^слишком длинный текст$|^text is required/, 'Матн жуда узун ёки бўш'],
  [/^report was not delivered$/, 'Ҳисобот юборилмади'],
];

const noticeRules: Rule[] = [
  [/^Остаток ниже минимума$/, 'Қолдиқ энг кам миқдордан паст'],
  [/^(.+): осталось (-?[\d.]+) мешк\. \((-?[\d.]+) т\), минимум (-?[\d.]+) мешк\.$/, '$1: $2 қоп ($3 т) қолди, энг кам миқдор $4 қоп.'],
  [/^Отчёт за день$/, 'Кунлик ҳисобот'],
  [/^Отчёт за (.+)\.$/, '$1 ҳисоботи.'],
  [/^Сегодня продаж не было\.$/, 'Бугун сотув бўлмади.'],
  [/^Продано (.+) мешк\. на (.+) сум \((\d+) продаж\)\.$/, '$1 қоп, $2 сўмга сотилди ($3 та сотув).'],
  [/^В кассе (.+) сум\.$/, 'Кассада $1 сўм.'],
  [/^В долг сегодня (.+) сум\.$/, 'Бугун қарзга $1 сўм сотилди.'],
  [/^Открытых должников нет\.$/, 'Қарздор йўқ.'],
  [/^Кто остался должен:$/, 'Қарздорлар:'],
  [/^… и ещё (\d+)\.$/, '… ва яна $1 та.'],
  [/^Оператору: срок долга наступил$/, 'Операторга: қарз муддати келди'],
  [/^Покупатель: (.*)$/, 'Харидор: $1'],
  [/^Сумма: ([\d.]+) т \((.*)\)$/, 'Миқдор: $1 т ($2)'],
  [/^Срок: (.*)$/, 'Муддат: $1'],
];

export function uzbekError(message: string) {
  const text = message.trim();
  for (const [rule, out] of errorRules) {
    if (!rule.test(text)) continue;
    return out.includes('$') ? text.replace(rule, out) : out;
  }
  return message;
}

export function uzbekNotice(text: string) {
  return text.split('\n').map((line) => {
    const rule = noticeRules.find(([pattern]) => pattern.test(line));
    return rule ? line.replace(rule[0], rule[1]) : line;
  }).join('\n');
}

export function uzbekChosen() {
  return uzChosen();
}

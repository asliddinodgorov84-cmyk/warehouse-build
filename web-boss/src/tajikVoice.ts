import { tajikPhrases } from './assistantTajik';

// Tajik answers as speech: numbers and dates in Tajik words, and spellings for the voices that read them.

const ones = ['сифр', 'як', 'ду', 'се', 'чор', 'панҷ', 'шаш', 'ҳафт', 'ҳашт', 'нӯҳ', 'даҳ', 'ёздаҳ', 'дувоздаҳ', 'сездаҳ',
  'чордаҳ', 'понздаҳ', 'шонздаҳ', 'ҳабдаҳ', 'ҳаждаҳ', 'нуздаҳ'];
const tens = ['', '', 'бист', 'сӣ', 'чил', 'панҷоҳ', 'шаст', 'ҳафтод', 'ҳаштод', 'навад'];
const hundreds = ['', 'сад', 'дусад', 'сесад', 'чорсад', 'панҷсад', 'шашсад', 'ҳафтсад', 'ҳаштсад', 'нӯҳсад'];
const months = ['январ', 'феврал', 'март', 'апрел', 'май', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр'];

/** «бист» → «бисту», «сӣ» → «сию»: the linking «ва» inside a number. */
const linked = (word: string) => (/[аеиоуӣӯ]$/.test(word) ? `${word.replace(/ӣ$/, 'и')}ю` : `${word}у`);
const pair = (head: string, rest: number) => (rest ? `${linked(head)} ${tajikNumber(rest)}` : head);

export function tajikNumber(value: number): string {
  const n = Math.floor(Math.abs(value));
  if (n < 20) return ones[n];
  if (n < 100) return pair(tens[Math.floor(n / 10)], n % 10);
  if (n < 1000) return pair(hundreds[Math.floor(n / 100)], n % 100);
  if (n < 1e6) return pair(n < 2000 ? 'ҳазор' : `${tajikNumber(Math.floor(n / 1000))} ҳазор`, n % 1000);
  if (n < 1e9) return pair(`${tajikNumber(Math.floor(n / 1e6))} миллион`, n % 1e6);
  return pair(`${tajikNumber(Math.floor(n / 1e9))} миллиард`, n % 1e9);
}

function ordinal(value: number) {
  const word = tajikNumber(value);
  return /[аеиоуӣӯ]$/.test(word) ? `${word.replace(/ӣ$/, 'и')}юм` : `${word}ум`;
}

function decimal(whole: number, digits: string) {
  const tail = digits.replace(/0+$/, '').slice(0, 3);
  if (!tail) return tajikNumber(whole);
  if (tail === '5') return whole ? `${linked(tajikNumber(whole))} ним` : 'ним';
  // Tajik counts tenths as «даҳяк»: 26,9 → «бисту шаш бутуну нӯҳ даҳяк».
  if (tail.length === 1) return `${whole ? `${tajikNumber(whole)} бутуну ` : ''}${tajikNumber(Number(tail))} даҳяк`;
  return `${tajikNumber(whole)} бутуну аз ${tajikNumber(10 ** tail.length)} ${tajikNumber(Number(tail))}`;
}

/** What the voice reads: no digits, brackets or line breaks, so no voice falls back to Russian numbers. */
export function spokenTajik(text: string) {
  return text
    .replace(/(\d{1,2})\.(\d{2})(?:\.\d{4})?(?!\d)/g, (all, day: string, month: string) => (months[Number(month) - 1] ? `${ordinal(Number(day))}и ${months[Number(month) - 1]}` : all))
    .replace(/(\d{1,2}):(\d{2})/g, (_all, hour: string, minute: string) => (Number(minute) ? `${linked(tajikNumber(Number(hour)))} ${tajikNumber(Number(minute))} дақиқа` : tajikNumber(Number(hour))))
    .replace(/(\d)\s*т(?=[\s.,)!?:]|$)/g, '$1 тонна')
    .replace(/(^|[^а-яёӣӯқғҳҷ])[МM][\s-]?(?=\d{3}(?!\d))/gi, '$1эм ')
    .replace(/([a-zа-яёӣӯқғҳҷ])(\d)/gi, '$1 $2')
    .replace(/(\d)\s*%/g, '$1 фоиз')
    .replace(/(^|[\s(])[-−](?=\d)/g, '$1минус ')
    .replace(/(\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?!\d)|\d+)(?:,(\d+))?/g, (_all, whole: string, digits?: string) => decimal(Number(whole.replace(/\D/g, '')), digits ?? ''))
    .replace(/\s*[—–·(]\s*/g, ', ')
    .replace(/[)«»]/g, '')
    .replace(/\s*\n+\s*/g, '. ')
    .replace(/([,:;.!?])(?:\s*[,.])+/g, '$1')
    .replace(/\s+/g, ' ')
    .replace(/^[,.\s]+/, '')
    .trim();
}

const latinLetters: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm',
  н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ц: 's', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '’',
  ы: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya', ӣ: 'i', ӯ: 'oʻ', қ: 'q', ғ: 'gʻ', ҳ: 'h', ҷ: 'j',
};

/**
 * No free service has a Tajik voice. The Uzbek one has the same қ, ғ, ҳ, ҷ and ӯ sounds and reads Latin
 * script, so Tajik is written for it in Uzbek letters.
 */
export function tajikLatin(text: string) {
  return text.toLowerCase().replace(/[а-яёӣӯқғҳҷ]/g, (letter, at: number, all: string) => (
    letter === 'е' && !/[бвгджзйклмнпрстфхцчшщқғҳҷ]/.test(all[at - 1] ?? '') ? 'ye' : latinLetters[letter] ?? letter));
}

const russianLetters: Record<string, string> = { ӣ: 'и', ӯ: 'у', қ: 'к', ғ: 'г', ҳ: 'х', ҷ: 'дж' };

/**
 * Persian is the closest language with a voice, and a Persian voice reads Tajik written in Persian script.
 * The spelling is phonetic, the way Persian writes loanwords: о → ا (дор → دار), short и → ی (бист → بیست),
 * е/э → ه (се → سه), у/ӯ → و, ҳ → ه, қ → ق, ъ → ئ. A word-initial vowel gets ئ (анбор → انبار is fine with ا).
 */
const persianLetters: Record<string, string> = {
  а: 'ا', б: 'ب', в: 'و', г: 'گ', ғ: 'غ', д: 'د', ж: 'ژ', з: 'ز', и: 'ی', ӣ: 'ی', й: 'ی', к: 'ک', қ: 'ق', л: 'ل', м: 'م',
  н: 'ن', о: 'ا', п: 'پ', р: 'ر', с: 'س', т: 'ت', у: 'و', ӯ: 'و', ф: 'ف', х: 'خ', ҳ: 'ه', ч: 'چ', ҷ: 'ج', ш: 'ش', щ: 'ش',
  ъ: 'ئ', ы: 'ی', ь: '',
};

export function tajikPersian(text: string) {
  return text.toLowerCase().replace(/ц/g, 'тс').split(/([^а-яёӣӯқғҳҷ]+)/).map((word, i) => {
    if (i % 2) return word;
    let out = '';
    for (let at = 0; at < word.length; at += 1) {
      const letter = word[at];
      const vowel = ({ а: 'ا', о: 'او', у: 'او', ӯ: 'او', и: 'ای', ӣ: 'ای', е: 'ای', э: 'ای', ё: 'یا', ю: 'یو', я: 'یا' } as Record<string, string>)[letter];
      if (vowel && at === 0) out += vowel;
      else if ('еэёюя'.includes(letter)) out += ({ е: 'ه', э: 'ه', ё: 'یا', ю: 'یو', я: 'یا' } as Record<string, string>)[letter];
      else out += persianLetters[letter] ?? letter;
    }
    return out;
  }).join('');
}

/** A Russian voice skips Tajik letters, so they are written with the nearest Russian ones. */
export const russianSpelling = (text: string) => text.toLowerCase().replace(/[ӣӯқғҳҷ]/g, (letter) => russianLetters[letter]);

const silence = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQQAAAAAAAAA';

/**
 * Safari plays sound only from an element or voice first used inside a tap. The answer comes seconds
 * later, so one shared player is started silently on the first tap and reused for every answer.
 */
export function createTapPlayer() {
  const audio = new Audio();
  let ready = false;
  audio.addEventListener('playing', () => { ready = true; });
  return {
    audio,
    unlock() {
      if (ready || !audio.paused) return;
      audio.src = silence;
      audio.play().catch(() => { /* the next tap tries again */ });
      const synth = window.speechSynthesis;
      if (synth && !synth.speaking) {
        const quiet = new SpeechSynthesisUtterance(' ');
        quiet.volume = 0;
        synth.speak(quiet);
      }
    },
  };
}

type TajikPhrase = keyof typeof tajikPhrases;

// The server voice is an outside service (Microsoft), so answers about debts and people never go there.
// Only these phrases may; a new phrase stays private until it is added here.
const publicPhrases: TajikPhrase[] = [
  'greet', 'welcome', 'help', 'offTopic', 'bossOnly', 'loading', 'signedOut', 'failed',
  'todayTitle', 'todaySold', 'todayNone', 'todayCredit', 'todayNoCredit', 'todayCash', 'todayStock', 'todayNoDebtors', 'todayDebtors', 'todayMore',
  'salesPaid',
  'stockHead', 'stockLine', 'stockLow', 'stockEmpty', 'salesHead', 'salesLine', 'salesNone', 'debtsNone',
  'reportHead', 'reportBrand', 'reportNoCost', 'reportWriteoff', 'reportNone', 'receiptsNone', 'loadersNone',
  'hintsHead', 'hintLow', 'hintNegative', 'hintNoCost', 'hintsNone',
  'saleCheck', 'saleNoQty', 'saleNoBrand', 'saleAskBrand', 'saleAskParty', 'saleAskPay', 'saleCancelled',
  'receiptCheck', 'receiptNoQty', 'receiptAskBrand', 'receiptAskParty', 'receiptCancelled',
];

const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** True when the whole answer is made of public phrases, numbers and cement brands from the warehouse. */
export function tajikPublic(text: string, brands: string[]) {
  const name = `(?:${[...brands.filter(Boolean).sort((a, b) => b.length - a.length).map(literal), '—'].join('|')})`;
  const period = (['periodToday', 'periodYesterday', 'periodWeek', 'periodMonth'] as const).map((key) => literal(tajikPhrases[key])).join('|');
  // Tajik dates read «31 декабр»; a person's name never fits these holes as a whole answer line.
  const holes: Record<string, string> = { name, names: `${name}(?:, ${name})*`, period: `(?:${period})`, date: '\\d{1,2} [а-я]+', due: '\\d{1,2} [а-я]+, соати \\d{1,2}:\\d{2}' };
  const rest = publicPhrases
    .map((key) => tajikPhrases[key])
    .sort((a, b) => b.length - a.length)
    .reduce((left, phrase) => left.replace(
      new RegExp(phrase.split(/\{(\w+)\}/).map((part, i) => (i % 2 ? holes[part] ?? '[-−—\\d\\s.,]+' : literal(part))).join(''), 'g'),
      '\n',
    ), text);
  return !/[\p{L}\p{N}]/u.test(rest);
}

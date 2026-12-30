import { tajikSpeech } from './api';
import { tajikPhrases } from './assistantTajik';

// Tajik answers as speech: numbers and dates in Tajik words, and a Russian spelling for the last-resort voice.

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

const russianLetters: Record<string, string> = { ӣ: 'и', ӯ: 'у', қ: 'к', ғ: 'г', ҳ: 'х', ҷ: 'дж' };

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

const savedVoice = 'wh-tajik-voice-1';

/**
 * The greeting is the same every time, so its sound is kept in the browser: asking for it on every
 * visit would use up the free monthly quota.
 */
export async function tajikAudio(token: string, text: string, signal: AbortSignal, keep: boolean) {
  const store = keep && 'caches' in window ? await caches.open(savedVoice).catch(() => null) : null;
  const name = `/tajik-voice/${encodeURIComponent(text)}`;
  const saved = await store?.match(name).catch(() => undefined);
  if (saved) return saved.blob();
  const blob = await tajikSpeech(token, text, signal);
  await store?.put(name, new Response(blob)).catch(() => undefined);
  return blob;
}

type TajikPhrase = keyof typeof tajikPhrases;

// The outside voice service keeps what it is sent, so answers about debts and people never go there.
// Only these phrases may; a new phrase stays private until it is added here.
const publicPhrases: TajikPhrase[] = [
  'greet', 'welcome', 'help', 'offTopic', 'bossOnly', 'loading', 'signedOut', 'failed',
  'todayTitle', 'todaySold', 'todayNone', 'todayCredit', 'todayNoCredit', 'todayCash', 'todayStock', 'todayNoDebtors',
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
  const holes: Record<string, string> = { name, names: `${name}(?:, ${name})*`, period: `(?:${period})` };
  const rest = publicPhrases
    .map((key) => tajikPhrases[key])
    .sort((a, b) => b.length - a.length)
    .reduce((left, phrase) => left.replace(
      new RegExp(phrase.split(/\{(\w+)\}/).map((part, i) => (i % 2 ? holes[part] ?? '[-−—\\d\\s.,]+' : literal(part))).join(''), 'g'),
      '\n',
    ), text);
  return !/[\p{L}\p{N}]/u.test(rest);
}

import { FormEvent, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Desk, createReceipt, createSale, deliverReport, findOrCreateParty, geminiStatus, speechAudio } from '../api';
import {
  AskContext, LedgerDraft, Phrase, ask, creditWords, hints, noWords, paidWords, say, spokenUzbek, teamReport, uzLatin, yesWords,
  tajikBrand,
} from '../assistant';
import { tajikNo, tajikPayment, tajikYes } from '../assistantTajik';
import { createTapPlayer, russianSpelling, spokenTajik, tajikLatin, tajikPublic } from '../tajikVoice';
import { translate, type Key, type Lang } from '../i18n';
import { tajikError } from '../tajik';
import { usePrefs } from '../prefs';
import { bags, bagsPerTon, inDays, localDay, localInput, money } from '../pages/format';
import { Seg, errorText } from './ui';

type DraftState = LedgerDraft & { state: 'open' | 'saving' | 'done' | 'cancelled'; due: string; lang: Lang; error?: string };
/** How to rebuild a reply when the interface switches to or from Tajik. */
type Again = (lang: Lang, ctx: AskContext) => string | Promise<string>;
type Note = { id: number; role: 'user' | 'bot'; text: string; draft?: DraftState; again?: Again };

const phrase = (key: Phrase, vars?: (lang: Lang) => Record<string, string | number>): Again => (lang) => say(lang, key, vars?.(lang));

function tajikSaveError(err: unknown) {
  const raw = err instanceof Error ? err.message : '';
  const shown = tajikError(raw);
  return shown && shown !== raw ? shown : translate('tg', 'assistSaveFailed');
}

function draftVoice(draftLang: Lang, uiLang: Lang): Lang {
  return uiLang === 'tg' || draftLang === 'tg' ? uiLang : draftLang;
}

const taps: { label: Key; boss: boolean }[] = [
  { label: 'tapToday', boss: true },
  { label: 'tapStock', boss: false },
  { label: 'tapSales', boss: false },
  { label: 'tapDebts', boss: true },
  { label: 'tapReport', boss: true },
  { label: 'tapLoaders', boss: true },
  { label: 'tapHints', boss: false },
];

const voiceKey = 'wh_voice';

/** Microphone recognition sometimes writes the same Tajik word several times. */
function oneTajikWord(text: string) {
  return text.replace(/([\p{L}][\p{L}'’ʻ-]*)(?:[\s,.;:!?…]+\1)+/giu, '$1');
}

let noteSeq = 0;
const nextId = () => {
  noteSeq += 1;
  return Date.now() * 100 + noteSeq;
};

/** Browser voices load late in Chrome; wait for them briefly. */
function browserVoices(): Promise<SpeechSynthesisVoice[]> {
  const synth = window.speechSynthesis;
  if (!synth) return Promise.resolve([]);
  const ready = synth.getVoices();
  if (ready.length) return Promise.resolve(ready);
  return new Promise((resolve) => {
    const done = () => {
      synth.removeEventListener('voiceschanged', done);
      resolve(synth.getVoices());
    };
    synth.addEventListener('voiceschanged', done);
    window.setTimeout(done, 1200);
  });
}

function DraftCard({ desk, draft, onChange, onConfirm, onCancel }: {
  desk: Desk;
  draft: DraftState;
  onChange: (patch: Partial<DraftState>) => void;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { t } = usePrefs();
  const sale = draft.kind === 'sale';
  const product = desk.products.find((row) => Number(row.id) === draft.productId);
  const perTon = bagsPerTon(product);
  const stockTon = Number(desk.stock.find((row) => Number(row.product_id) === draft.productId)?.stock_ton || 0);
  const locked = draft.state !== 'open';
  const parties = sale ? desk.buyers : desk.suppliers;
  const known = parties.some((row) => String(row.name).trim().toLowerCase() === draft.party.trim().toLowerCase());
  const needPay = sale && draft.credit === null;
  const payValue = draft.credit === null ? '' : draft.credit ? 'credit' : 'paid';
  return (
    <div className="assist-confirm">
      <b>{sale ? t('assistSaleTitle') : t('assistReceiptTitle')}</b>
      <label className="field">
        <span>{t('brandCol')}</span>
        <select value={draft.productId} disabled={locked} onChange={(event) => onChange({ productId: Number(event.target.value) })}>
          {desk.stock.map((row) => {
            const id = Number(row.product_id);
            const factor = bagsPerTon(desk.products.find((item) => Number(item.id) === id));
            return <option key={id} value={id}>{draft.lang === 'tg' ? tajikBrand(String(row.name || row.product_name || '')) : row.name || row.product_name} · {bags(Number(row.stock_ton || 0) * factor)} {t('bags')}</option>;
          })}
        </select>
      </label>
      <div className="form-row">
        <label className="field">
          <span>{t('bagsLong')}</span>
          <input type="number" min="1" step="1" value={draft.bags || ''} disabled={locked} onChange={(event) => onChange({ bags: Number(event.target.value) })} />
        </label>
        <label className="field">
          <span>{sale ? t('pricePerBag') : t('priceBuyBag')}</span>
          <input type="number" min="0" step="100" value={draft.priceBag || ''} disabled={locked} onChange={(event) => onChange({ priceBag: Number(event.target.value) })} />
        </label>
      </div>
      <label className="field">
        <span>{sale ? t('buyer') : t('supplier')}</span>
        <input
          list={sale ? 'assist-buyers' : 'assist-suppliers'}
          value={draft.party}
          disabled={locked}
          onChange={(event) => onChange({ party: event.target.value, partyKnown: parties.some((row) => String(row.name).trim().toLowerCase() === event.target.value.trim().toLowerCase()) })}
        />
        <datalist id={sale ? 'assist-buyers' : 'assist-suppliers'}>
          {parties.map((row) => <option key={row.id} value={row.name} />)}
        </datalist>
      </label>
      {!locked && !known && draft.party.trim() && <p className="muted">{t('assistNewParty')}</p>}
      {sale && !locked && (
        <Seg
          value={payValue}
          onChange={(value) => onChange({ credit: value === 'credit' })}
          options={[{ value: 'paid', label: t('paid') }, { value: 'credit', label: t('credit') }]}
        />
      )}
      {needPay && !locked && <p className="err">{t('assistPickPay')}</p>}
      {sale && draft.credit && (
        <label className="field">
          <span>{t('promised')}</span>
          <input type="datetime-local" value={draft.due} disabled={locked} onChange={(event) => onChange({ due: event.target.value })} />
        </label>
      )}
      <p className={sale && draft.bags / perTon > stockTon + 1e-9 ? 'err' : 'muted'}>
        {money(draft.bags * draft.priceBag)} {t('sum')}
        {sale ? <> · {t('inStock', { n: `${bags(stockTon * perTon)} ${t('bags')}` })}</> : null}
      </p>
      {draft.error && <p className="err">{draft.error}</p>}
      {draft.state === 'open' || draft.state === 'saving' ? (
        <div className="acts">
          <button type="button" className="btn sm" disabled={draft.state === 'saving' || needPay} onClick={onConfirm}>
            {draft.state === 'saving' ? <i className="btn-spin" aria-hidden="true" /> : t('confirm')}
          </button>
          <button type="button" className="btn danger sm" disabled={draft.state === 'saving'} onClick={onCancel}>{t('cancel')}</button>
        </div>
      ) : (
        <span className="pill">{draft.state === 'done' ? t('saved') : t('cancel')}</span>
      )}
    </div>
  );
}

export function Assistant({ desk, token, boss = false, onChanged, autoOpen = false }: {
  desk: Desk | null;
  token: string | null;
  boss?: boolean;
  onChanged?: () => void | Promise<void>;
  autoOpen?: boolean;
}) {
  const { lang, t } = usePrefs();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [notes, setNotes] = useState<Note[]>(() => [{ id: nextId(), role: 'bot', text: say(lang, 'greet'), again: phrase('greet') }]);
  const [listening, setListening] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [voiceOn, setVoiceOn] = useState(() => localStorage.getItem(voiceKey) !== 'off');
  const ctx = useRef({ desk, token, boss, uiLang: lang });
  const voiceRef = useRef(voiceOn);
  const mic = useRef<any>(null);
  const turn = useRef(0);
  const clip = useRef<HTMLAudioElement | null>(null);
  const tajikPlayer = useRef<ReturnType<typeof createTapPlayer> | null>(null);
  const missingVoiceTold = useRef(false);
  const geminiTold = useRef(false);
  const greeted = useRef(false);
  const log = useRef<HTMLDivElement | null>(null);
  const shownLang = useRef(lang);
  ctx.current = { desk, token, boss, uiLang: lang };
  voiceRef.current = voiceOn;

  useEffect(() => {
    const box = log.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [notes, open]);

  useEffect(() => {
    if (!open || !token || !boss || geminiTold.current) return;
    let alive = true;
    void geminiStatus(token).then((status) => {
      if (!alive || status.ready || geminiTold.current) return;
      geminiTold.current = true;
      const text = lang === 'uz' ? (status.message_uz || say('uz', 'geminiMissing')) : (status.message_ru || say('ru', 'geminiMissing'));
      const again: Again = (to) => (to === 'tg' ? say('tg', 'geminiMissing') : to === 'uz' ? (status.message_uz || say('uz', 'geminiMissing')) : (status.message_ru || say('ru', 'geminiMissing')));
      addNotes({ id: nextId(), role: 'bot', text: lang === 'tg' ? say('tg', 'geminiMissing') : text, again });
    }).catch(() => {
      /* status is optional; the old assistant keeps working */
    });
    return () => { alive = false; };
  }, [open, token, boss, lang]);

  useEffect(() => {
    const before = shownLang.current;
    shownLang.current = lang;
    if (before !== lang && (before === 'tg' || lang === 'tg')) {
      missingVoiceTold.current = false;
      setNotes((list) => list.map((note) => (note.draft?.error ? { ...note, draft: { ...note.draft, error: undefined } } : note)));
      for (const note of notes) {
        if (!note.again) continue;
        void Promise.resolve().then(() => note.again?.(lang, ctx.current)).then((text) => {
          if (text === undefined || ctx.current.uiLang !== lang) return;
          setNotes((list) => list.map((item) => (item.id === note.id ? { ...item, text } : item)));
        }).catch(() => { /* keep the old line */ });
      }
    } else {
      setNotes((list) => (list.length === 1 && list[0].role === 'bot' && !list[0].draft ? [{ ...list[0], text: say(lang, 'greet') }] : list));
    }
    stopListening();
    stopSpeech();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);

  useEffect(() => {
    if (lang !== 'tg') return;
    const unlock = () => {
      if (!voiceRef.current) return;
      tajikPlayer.current ??= createTapPlayer();
      tajikPlayer.current.unlock();
    };
    window.addEventListener('click', unlock, true);
    window.addEventListener('keydown', unlock, true);
    return () => {
      window.removeEventListener('click', unlock, true);
      window.removeEventListener('keydown', unlock, true);
    };
  }, [lang]);

  useEffect(() => () => {
    stopListening();
    stopSpeech();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function addNotes(...items: Note[]) {
    setNotes((list) => [...list, ...items]);
  }

  function stopSpeech() {
    turn.current += 1;
    window.speechSynthesis?.cancel();
    if (clip.current) {
      clip.current.pause();
      clip.current = null;
    }
  }

  function stopListening() {
    const rec = mic.current;
    mic.current = null;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try { rec.abort(); } catch { /* already stopped */ }
    }
    setListening(false);
  }

  function voiceMissing(speechLang: Lang) {
    if (missingVoiceTold.current) return;
    missingVoiceTold.current = true;
    addNotes({ id: nextId(), role: 'bot', text: say(speechLang, 'voiceMissing'), again: phrase('voiceMissing') });
  }

  function utter(text: string, voice: SpeechSynthesisVoice) {
    const line = new SpeechSynthesisUtterance(text);
    line.voice = voice;
    line.lang = voice.lang;
    window.speechSynthesis.speak(line);
  }

  // Resolves when the clip ends, or at once when a newer answer stops it.
  function played(audio: HTMLAudioElement, url: string, mine: number) {
    return new Promise<void>((resolve) => {
      const done = () => { URL.revokeObjectURL(url); resolve(); };
      clip.current = audio;
      audio.src = url;
      audio.onended = done;
      audio.onerror = done;
      audio.onpause = () => { if (turn.current !== mine) resolve(); };
      audio.play().catch(done);
    });
  }

  function uttered(text: string, voice: SpeechSynthesisVoice, mine: number) {
    return new Promise<void>((resolve) => {
      const line = new SpeechSynthesisUtterance(text);
      line.voice = voice;
      line.lang = voice.lang;
      const finish = () => { window.clearInterval(watch); resolve(); };
      const watch = window.setInterval(() => { if (turn.current !== mine) finish(); }, 200);
      line.onend = finish;
      line.onerror = finish;
      window.speechSynthesis.speak(line);
    });
  }

  // Tajik: the browser's Tajik voice, else the server's Uzbek Madina voice reading Tajik in
  // Uzbek letters, else a Russian voice reading Tajik spelling. A Persian voice is never used: it reads
  // Tajik with an Iranian accent.
  // A line with debts or people's names skips the server: its voice is an outside service.
  // When none of them works the answer simply stays text.
  async function speakTajik(text: string, voices: SpeechSynthesisVoice[], mine: number) {
    const tg = voices.find((item) => /^tg([-_]|$)/i.test(item.lang));
    if (tg) {
      utter(spokenTajik(text), tg);
      return;
    }
    // Before the first tap browsers block sound, so there is nothing to ask the server for.
    if (navigator.userActivation?.hasBeenActive === false) return;
    const key = ctx.current.token;
    // Answers show brand names in Tajik («Сементи М400»), so both spellings count as known brands.
    const brands = (ctx.current.desk?.products ?? []).concat(ctx.current.desk?.stock ?? [])
      .flatMap((row) => { const name = String(row.name || row.product_name || ''); return [name, name.replace(/(^|\s)[Цц]емент(?=\s|$)/g, '$1Сементи')]; });
    const ru = voices.find((item) => item.lang.toLowerCase().startsWith('ru'));
    // Lines the server may read are joined into one clip, so there is no wait and no pause between them.
    // A line with debts or names is read by the Russian voice, in its place.
    const lines = text.split('\n').map((part) => part.replace(/^[\s—–-]+/, '').trim()).filter(Boolean);
    const open = lines.map((line) => Boolean(key) && tajikPublic(line, brands));
    for (let at = 0; at < lines.length;) {
      if (turn.current !== mine || !voiceRef.current) return;
      let end = at;
      while (end < lines.length && open[end] === open[at]) end += 1;
      const spoken = spokenTajik(lines.slice(at, end).join('\n'));
      at = end;
      let heard = false;
      if (open[at - 1]) {
        try {
          const blob = await speechAudio(key as string, tajikLatin(spoken), 'tg');
          if (turn.current !== mine || !voiceRef.current) return;
          await played(tajikPlayer.current?.audio ?? new Audio(), URL.createObjectURL(blob), mine);
          heard = true;
        } catch {
          if (turn.current !== mine || !voiceRef.current) return;
        }
      }
      if (!heard && ru) await uttered(russianSpelling(spoken), ru, mine);
    }
  }

  // Uzbek is read only by an Uzbek voice: the browser's uz-UZ voice, else the server's Sardor voice.
  // Without either the answer stays text; a Russian voice never reads Uzbek.
  async function speak(text: string, speechLang: Lang) {
    stopSpeech();
    if (!voiceRef.current) return;
    const mine = turn.current;
    const voices = await browserVoices();
    if (turn.current !== mine || !voiceRef.current) return;
    if (speechLang === 'ru') {
      const ru = voices.find((item) => /милена|milena/i.test(item.name)) || voices.find((item) => item.lang.toLowerCase().startsWith('ru'));
      if (ru) utter(text.replace(/\n+/g, '. '), ru);
      else voiceMissing('ru');
      return;
    }
    if (speechLang === 'tg') {
      await speakTajik(text, voices, mine);
      return;
    }
    const spoken = spokenUzbek(text);
    const uz = voices.find((item) => item.lang.toLowerCase().replace('_', '-').startsWith('uz'));
    if (uz) {
      utter(spoken, uz);
      return;
    }
    const key = ctx.current.token;
    if (key) {
      try {
        const blob = await speechAudio(key, uzLatin(spoken));
        if (turn.current !== mine || !voiceRef.current) return;
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        clip.current = audio;
        audio.onended = () => URL.revokeObjectURL(url);
        await audio.play();
        return;
      } catch {
        if (turn.current !== mine) return;
      }
    }
    voiceMissing('uz');
  }

  function toggleVoice() {
    const next = !voiceOn;
    setVoiceOn(next);
    voiceRef.current = next;
    localStorage.setItem(voiceKey, next ? 'on' : 'off');
    if (!next) stopSpeech();
  }

  function micProblem(code: string) {
    const key: Key = code === 'not-allowed' || code === 'service-not-allowed'
      ? 'assistMicDenied'
      : code === 'language-not-supported'
        ? 'assistMicLang'
        : code === 'no-speech'
          ? 'assistNoSpeech'
          : 'assistMicError';
    addNotes({ id: nextId(), role: 'bot', text: t(key), again: (to) => translate(to, key) });
  }

  // One press listens for one question; a second press or closing the window stops it.
  function toggleMic() {
    if (listening) {
      stopListening();
      return;
    }
    const Ctor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!Ctor) {
      addNotes({ id: nextId(), role: 'bot', text: t('assistNoVoice'), again: (to) => translate(to, 'assistNoVoice') });
      return;
    }
    stopSpeech();
    const rec = new Ctor();
    rec.lang = lang === 'uz' ? 'uz-UZ' : lang === 'tg' ? 'tg-TJ' : 'ru-RU';
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onresult = (event: any) => {
      const result = event.results?.[event.results.length - 1];
      const said = String(result?.[0]?.transcript || '').trim();
      const heard = lang === 'tg' ? oneTajikWord(said) : said;
      if (!heard) return;
      setDraft(heard);
      if (result.isFinal) {
        stopListening();
        void push(heard);
      }
    };
    rec.onerror = (event: any) => {
      const code = String(event?.error || '');
      stopListening();
      if (code !== 'aborted') micProblem(code);
    };
    rec.onend = () => {
      if (mic.current === rec) stopListening();
    };
    mic.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      stopListening();
      micProblem('start');
    }
  }

  function closePanel() {
    stopListening();
    stopSpeech();
    setOpen(false);
  }

  function openDraftNote(list: Note[] = notes) {
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const note = list[i];
      if (note.draft?.state === 'open') return note;
    }
    return undefined;
  }

  async function push(question: string) {
    const text = (lang === 'tg' ? oneTajikWord(question) : question).trim();
    if (!text) return;
    setDraft('');
    setOpen(true);

    const pending = openDraftNote();
    if (pending?.draft) {
      if (yesWords.test(text) || (lang === 'tg' && tajikYes(text))) {
        addNotes({ id: nextId(), role: 'user', text });
        await confirmDraft(pending);
        return;
      }
      if (noWords.test(text) || (lang === 'tg' && tajikNo(text))) {
        addNotes({ id: nextId(), role: 'user', text });
        cancelDraft(pending);
        return;
      }
      if (pending.draft.kind === 'sale' && pending.draft.credit === null) {
        const pay = lang === 'tg' ? tajikPayment(text) : null;
        const norm = pay === null ? text.toLowerCase() : pay ? 'долг' : 'оплатил';
        const tipLang = draftVoice(pending.draft.lang, lang);
        if (creditWords.test(norm) && !paidWords.test(norm)) {
          addNotes({ id: nextId(), role: 'user', text });
          patchDraft(pending.id, { credit: true });
          const tip = say(tipLang, 'saleCheck');
          addNotes({ id: nextId(), role: 'bot', text: tip, again: phrase('saleCheck') });
          void speak(tip, tipLang);
          return;
        }
        if (paidWords.test(norm)) {
          addNotes({ id: nextId(), role: 'user', text });
          patchDraft(pending.id, { credit: false });
          const tip = say(tipLang, 'saleCheck');
          addNotes({ id: nextId(), role: 'bot', text: tip, again: phrase('saleCheck') });
          void speak(tip, tipLang);
          return;
        }
      }
    }

    addNotes({ id: nextId(), role: 'user', text });
    setThinking(true);
    try {
      const asked = ctx.current;
      let reply = await ask(asked, text);
      const now = ctx.current.uiLang;
      if (now !== asked.uiLang && (now === 'tg' || asked.uiLang === 'tg')) reply = await ask(asked, text, now);
      const again: Again = async (to, live) => (await ask({ ...live, uiLang: asked.uiLang }, text, to)).text;
      const next = reply.draft
        ? {
          ...reply.draft,
          // Prefer the exact party name if the person already typed a known one into a previous card.
          state: 'open' as const,
          due: localInput(inDays(7)),
          lang: reply.lang,
        }
        : undefined;
      addNotes({ id: nextId(), role: 'bot', text: reply.text, draft: next, again });
      void speak(reply.text, reply.lang);
    } finally {
      setThinking(false);
    }
  }

  function patchDraft(id: number, patch: Partial<DraftState>) {
    setNotes((list) => list.map((note) => (note.id === id && note.draft ? { ...note, draft: { ...note.draft, ...patch } } : note)));
  }

  async function confirmDraft(note: Note) {
    const draft = note.draft;
    const { desk: current, token: key } = ctx.current;
    if (!draft || !current || !key) return;
    const product = current.products.find((row) => Number(row.id) === draft.productId);
    const perTon = bagsPerTon(product);
    const stockTon = Number(current.stock.find((row) => Number(row.product_id) === draft.productId)?.stock_ton || 0);
    const qtyTon = Math.round((draft.bags / perTon) * 1000) / 1000;
    if (!product || !draft.party.trim() || !(draft.bags > 0)) {
      patchDraft(note.id, { error: t('required') });
      return;
    }
    if (draft.kind === 'sale') {
      if (draft.credit === null) {
        patchDraft(note.id, { error: t('assistPickPay') });
        return;
      }
      if (!(draft.priceBag > 0)) {
        patchDraft(note.id, { error: t('required') });
        return;
      }
      if (qtyTon > stockTon + 1e-9) {
        patchDraft(note.id, { error: `${t('notEnough')}: ${bags(stockTon * perTon)} ${t('bags')}` });
        return;
      }
    }
    patchDraft(note.id, { state: 'saving', error: undefined });
    const replyLang = draftVoice(draft.lang, ctx.current.uiLang);
    try {
      if (draft.kind === 'sale') {
        const buyerId = await findOrCreateParty(key, current.buyers, draft.party, '', 'buyer');
        await createSale(key, {
          buyerId,
          productId: draft.productId,
          qtyTon,
          priceTon: Math.round(draft.priceBag * perTon * 100) / 100,
          credit: Boolean(draft.credit),
          dueAt: draft.credit ? new Date(draft.due).toISOString() : undefined,
          notes: 'Ёрдамчи',
        });
        patchDraft(note.id, { state: 'done' });
        const again = phrase('saleSaved', (to) => ({
          buyer: draft.party.trim(),
          name: replyLang === 'tg' ? tajikBrand(String(product.name)) : String(product.name),
          bags: bags(draft.bags),
          sum: money(draft.bags * draft.priceBag),
          pay: say(to, draft.credit ? 'credit' : 'paid'),
        }));
        const saved = String(again(replyLang, ctx.current));
        addNotes({ id: nextId(), role: 'bot', text: saved, again });
        void speak(saved, replyLang);
      } else {
        const supplierId = await findOrCreateParty(key, current.suppliers, draft.party, '', 'supplier');
        await createReceipt(key, {
          supplierId,
          productId: draft.productId,
          qtyTon,
          priceTon: draft.priceBag > 0 ? Math.round(draft.priceBag * perTon * 100) / 100 : undefined,
          notes: 'Ёрдамчи',
          date: localDay(),
        });
        patchDraft(note.id, { state: 'done' });
        const price = money(draft.priceBag);
        const priceBit = (to: Lang) => (draft.priceBag > 0
          ? (to === 'tg' ? `, нархи як халта ${price} сум` : to === 'uz' ? `, қопи ${price} сўм` : `, ${price} сум за мешок`)
          : '');
        const again = phrase('receiptSaved', (to) => ({
          supplier: draft.party.trim(),
          name: replyLang === 'tg' ? tajikBrand(String(product.name)) : String(product.name),
          bags: bags(draft.bags),
          price: priceBit(to),
        }));
        const saved = String(again(replyLang, ctx.current));
        addNotes({ id: nextId(), role: 'bot', text: saved, again });
        void speak(saved, replyLang);
      }
      await onChanged?.();
    } catch (err) {
      // Server messages are Russian; in Uzbek mode show only the Uzbek text.
      patchDraft(note.id, { state: 'open', error: lang === 'uz' ? t('assistSaveFailed') : lang === 'tg' ? tajikSaveError(err) : errorText(err, t('assistSaveFailed')) });
    }
  }

  function cancelDraft(note: Note) {
    const kind = note.draft?.kind ?? 'sale';
    patchDraft(note.id, { state: 'cancelled' });
    const key = kind === 'receipt' ? 'receiptCancelled' : 'saleCancelled';
    addNotes({ id: nextId(), role: 'bot', text: say(draftVoice(note.draft?.lang ?? lang, lang), key), again: phrase(key) });
  }

  useEffect(() => {
    if (!autoOpen || greeted.current || !desk) return;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(() => {
      greeted.current = true;
      setOpen(true);
      const hello = say(lang, 'welcome');
      setNotes([
        { id: nextId(), role: 'bot', text: hello, again: phrase('welcome') },
        { id: nextId(), role: 'bot', text: hints(desk, lang, boss), again: (to) => hints(desk, to, boss) },
      ]);
      void speak(hello, lang);
    }, still ? 0 : 1900);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpen, desk, lang, boss]);

  async function sendReport() {
    if (!desk || !token) return;
    setThinking(true);
    try {
      const text = await teamReport(ctx.current, lang);
      let status: Key = 'assistReportSent';
      try {
        await deliverReport(token, text);
      } catch {
        status = 'assistReportFailed';
      }
      const done = status;
      addNotes({ id: nextId(), role: 'bot', text: `${text}\n\n${t(done)}`, again: async (to, live) => `${await teamReport(live, to)}\n\n${translate(to, done)}` });
    } catch {
      addNotes({ id: nextId(), role: 'bot', text: t('assistReportFailed'), again: (to) => translate(to, 'assistReportFailed') });
    } finally {
      setThinking(false);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    stopListening();
    void push(draft);
  }

  const robot = (
    <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true">
      <circle cx="12" cy="3.2" r="1.5" fill="currentColor" />
      <path d="M12 4.6v2.2" stroke="currentColor" strokeWidth="1.8" />
      <rect x="4" y="7" width="16" height="12" rx="4" fill="currentColor" />
      <circle cx="9" cy="12.2" r="1.35" fill="var(--accent)" />
      <circle cx="15" cy="12.2" r="1.35" fill="var(--accent)" />
      <path d="M9 15.4h6" stroke="var(--accent)" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );

  const micIcon = (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
    </svg>
  );

  const speakerIcon = (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
      {voiceOn ? <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" /> : <path d="M16 9.5l5 5M21 9.5l-5 5" />}
    </svg>
  );

  return createPortal(
    <>
      {open && (
        <section className="assist" aria-label={t('assistName')}>
          <header>
            <strong>{t('assistName')}</strong>
            <div className="assist-head-acts">
              <button type="button" className={voiceOn ? 'btn ghost sm' : 'btn soft sm'} aria-pressed={!voiceOn} onClick={toggleVoice}>
                {speakerIcon}{voiceOn ? t('voiceOff') : t('voiceOn')}
              </button>
              <button type="button" className="btn ghost sm" onClick={closePanel}>{t('assistClose')}</button>
            </div>
          </header>
          <div className="assist-log" ref={log} aria-live="polite">
            {notes.map((note) => (
              <div key={note.id} className={`assist-note ${note.role}`}>
                <p className={note.role}>{note.text}</p>
                {note.draft && desk && (
                  <DraftCard desk={desk} draft={note.draft}
                    onChange={(patch) => patchDraft(note.id, patch)}
                    onConfirm={() => void confirmDraft(note)}
                    onCancel={() => cancelDraft(note)} />
                )}
              </div>
            ))}
            {thinking && <p className="bot assist-typing" aria-label="…"><i /><i /><i /></p>}
          </div>
          <div className="assist-taps">
            {taps.filter((tap) => boss || !tap.boss).map((tap) => (
              <button key={tap.label} type="button" onClick={() => void push(t(tap.label))}>
                {t(tap.label)}
              </button>
            ))}
          </div>
          <form onSubmit={onSubmit}>
            <input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={t('assistAsk')} aria-label={t('assistAsk')} />
            <button type="button" className={listening ? 'assist-mic on' : 'assist-mic'} aria-pressed={listening}
              aria-label={listening ? t('assistMicStop') : t('assistMicStart')} title={listening ? t('assistMicStop') : t('assistMicStart')} onClick={toggleMic}>
              {listening && <i className="assist-rec" aria-hidden="true" />}
              {micIcon}
              <span>{listening ? t('assistListening') : t('assistVoice')}</span>
            </button>
            <button type="submit">{t('assistSend')}</button>
          </form>
          {desk && boss && (
            <button type="button" className="assist-send" onClick={() => void sendReport()}>{t('assistReport')}</button>
          )}
        </section>
      )}
      <button
        type="button"
        className="assist-fab"
        aria-label={t('assistName')}
        aria-expanded={open}
        onClick={() => (open ? closePanel() : setOpen(true))}
      >
        {robot}
      </button>
    </>,
    document.body,
  );
}

import { FormEvent, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Desk, createSale, deliverReport, findOrCreateParty, speechAudio } from '../api';
import { SaleIntent, ask, hints, say, spokenUzbek, teamReport, uzLatin } from '../assistant';
import type { Key, Lang } from '../i18n';
import { usePrefs } from '../prefs';
import { bags, bagsPerTon, inDays, localInput, money } from '../pages/format';
import { Seg, errorText } from './ui';

type SaleState = SaleIntent & { state: 'open' | 'saving' | 'done' | 'cancelled'; due: string; lang: Lang; error?: string };
type Note = { id: number; role: 'user' | 'bot'; text: string; sale?: SaleState };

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

function SaleCard({ desk, sale, onChange, onConfirm, onCancel }: {
  desk: Desk;
  sale: SaleState;
  onChange: (patch: Partial<SaleState>) => void;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { t } = usePrefs();
  const product = desk.products.find((row) => Number(row.id) === sale.productId);
  const perTon = bagsPerTon(product);
  const stockTon = Number(desk.stock.find((row) => Number(row.product_id) === sale.productId)?.stock_ton || 0);
  const locked = sale.state !== 'open';
  return (
    <div className="assist-confirm">
      <b>{t('assistSaleTitle')}</b>
      <label className="field">
        <span>{t('brandCol')}</span>
        <select value={sale.productId} disabled={locked} onChange={(event) => onChange({ productId: Number(event.target.value) })}>
          {desk.stock.map((row) => {
            const id = Number(row.product_id);
            const factor = bagsPerTon(desk.products.find((item) => Number(item.id) === id));
            return <option key={id} value={id}>{row.name || row.product_name} · {bags(Number(row.stock_ton || 0) * factor)} {t('bags')}</option>;
          })}
        </select>
      </label>
      <div className="form-row">
        <label className="field">
          <span>{t('bagsLong')}</span>
          <input type="number" min="1" step="1" value={sale.bags || ''} disabled={locked} onChange={(event) => onChange({ bags: Number(event.target.value) })} />
        </label>
        <label className="field">
          <span>{t('pricePerBag')}</span>
          <input type="number" min="0" step="100" value={sale.priceBag || ''} disabled={locked} onChange={(event) => onChange({ priceBag: Number(event.target.value) })} />
        </label>
      </div>
      <label className="field">
        <span>{t('buyer')}</span>
        <input list="assist-buyers" value={sale.buyer} disabled={locked} onChange={(event) => onChange({ buyer: event.target.value })} />
        <datalist id="assist-buyers">
          {desk.buyers.map((row) => <option key={row.id} value={row.name} />)}
        </datalist>
      </label>
      {!locked && (
        <Seg value={sale.credit ? 'credit' : 'paid'} onChange={(value) => onChange({ credit: value === 'credit' })}
          options={[{ value: 'paid', label: t('paid') }, { value: 'credit', label: t('credit') }]} />
      )}
      {sale.credit && (
        <label className="field">
          <span>{t('promised')}</span>
          <input type="datetime-local" value={sale.due} disabled={locked} onChange={(event) => onChange({ due: event.target.value })} />
        </label>
      )}
      <p className={sale.bags / perTon > stockTon + 1e-9 ? 'err' : 'muted'}>
        {money(sale.bags * sale.priceBag)} {t('sum')} · {t('inStock', { n: `${bags(stockTon * perTon)} ${t('bags')}` })}
      </p>
      {sale.error && <p className="err">{sale.error}</p>}
      {sale.state === 'open' || sale.state === 'saving' ? (
        <div className="acts">
          <button type="button" className="btn sm" disabled={sale.state === 'saving'} onClick={onConfirm}>
            {sale.state === 'saving' ? <i className="btn-spin" aria-hidden="true" /> : t('confirm')}
          </button>
          <button type="button" className="btn soft sm" disabled={sale.state === 'saving'} onClick={onCancel}>{t('cancel')}</button>
        </div>
      ) : (
        <span className="pill">{sale.state === 'done' ? t('saved') : t('cancel')}</span>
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
  const [notes, setNotes] = useState<Note[]>(() => [{ id: nextId(), role: 'bot', text: say(lang, 'greet') }]);
  const [listening, setListening] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [voiceOn, setVoiceOn] = useState(() => localStorage.getItem(voiceKey) !== 'off');
  const ctx = useRef({ desk, token, boss, uiLang: lang });
  const voiceRef = useRef(voiceOn);
  const mic = useRef<any>(null);
  const turn = useRef(0);
  const clip = useRef<HTMLAudioElement | null>(null);
  const missingVoiceTold = useRef(false);
  const greeted = useRef(false);
  const log = useRef<HTMLDivElement | null>(null);
  ctx.current = { desk, token, boss, uiLang: lang };
  voiceRef.current = voiceOn;

  useEffect(() => {
    const box = log.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [notes, open]);

  useEffect(() => {
    setNotes((list) => (list.length === 1 && list[0].role === 'bot' && !list[0].sale ? [{ ...list[0], text: say(lang, 'greet') }] : list));
    stopListening();
    stopSpeech();
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    addNotes({ id: nextId(), role: 'bot', text: say(speechLang, 'voiceMissing') });
  }

  function utter(text: string, voice: SpeechSynthesisVoice) {
    const line = new SpeechSynthesisUtterance(text);
    line.voice = voice;
    line.lang = voice.lang;
    window.speechSynthesis.speak(line);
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
    addNotes({ id: nextId(), role: 'bot', text: t(key) });
  }

  // One press listens for one question; a second press or closing the window stops it.
  function toggleMic() {
    if (listening) {
      stopListening();
      return;
    }
    const Ctor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!Ctor) {
      addNotes({ id: nextId(), role: 'bot', text: t('assistNoVoice') });
      return;
    }
    stopSpeech();
    const rec = new Ctor();
    rec.lang = lang === 'uz' ? 'uz-UZ' : 'ru-RU';
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onresult = (event: any) => {
      const result = event.results?.[event.results.length - 1];
      const said = String(result?.[0]?.transcript || '').trim();
      if (!said) return;
      setDraft(said);
      if (result.isFinal) {
        stopListening();
        void push(said);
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

  async function push(question: string) {
    const text = question.trim();
    if (!text) return;
    setDraft('');
    setOpen(true);
    addNotes({ id: nextId(), role: 'user', text });
    setThinking(true);
    try {
      const reply = await ask(ctx.current, text);
      const sale = reply.draft
        ? { ...reply.draft, state: 'open' as const, due: localInput(inDays(7)), lang: reply.lang }
        : undefined;
      addNotes({ id: nextId(), role: 'bot', text: reply.text, sale });
      void speak(reply.text, reply.lang);
    } finally {
      setThinking(false);
    }
  }

  function patchSale(id: number, patch: Partial<SaleState>) {
    setNotes((list) => list.map((note) => (note.id === id && note.sale ? { ...note, sale: { ...note.sale, ...patch } } : note)));
  }

  async function confirmSale(note: Note) {
    const sale = note.sale;
    const { desk: current, token: key } = ctx.current;
    if (!sale || !current || !key) return;
    const product = current.products.find((row) => Number(row.id) === sale.productId);
    const perTon = bagsPerTon(product);
    const stockTon = Number(current.stock.find((row) => Number(row.product_id) === sale.productId)?.stock_ton || 0);
    const qtyTon = Math.round((sale.bags / perTon) * 1000) / 1000;
    if (!product || !sale.buyer.trim() || !(sale.bags > 0) || !(sale.priceBag > 0)) {
      patchSale(note.id, { error: t('required') });
      return;
    }
    if (qtyTon > stockTon + 1e-9) {
      patchSale(note.id, { error: `${t('notEnough')}: ${bags(stockTon * perTon)} ${t('bags')}` });
      return;
    }
    patchSale(note.id, { state: 'saving', error: undefined });
    try {
      const buyerId = await findOrCreateParty(key, current.buyers, sale.buyer, '', 'buyer');
      await createSale(key, {
        buyerId,
        productId: sale.productId,
        qtyTon,
        priceTon: Math.round(sale.priceBag * perTon * 100) / 100,
        credit: sale.credit,
        dueAt: sale.credit ? new Date(sale.due).toISOString() : undefined,
        notes: 'Ёрдамчи',
      });
      patchSale(note.id, { state: 'done' });
      const saved = say(sale.lang, 'saleSaved', {
        buyer: sale.buyer.trim(),
        name: String(product.name),
        bags: bags(sale.bags),
        sum: money(sale.bags * sale.priceBag),
        pay: say(sale.lang, sale.credit ? 'credit' : 'paid'),
      });
      addNotes({ id: nextId(), role: 'bot', text: saved });
      void speak(saved, sale.lang);
      await onChanged?.();
    } catch (err) {
      // Server messages are Russian; in Uzbek mode show only the Uzbek text.
      patchSale(note.id, { state: 'open', error: lang === 'uz' ? t('assistSaveFailed') : errorText(err, t('assistSaveFailed')) });
    }
  }

  function cancelSale(note: Note) {
    patchSale(note.id, { state: 'cancelled' });
    addNotes({ id: nextId(), role: 'bot', text: say(note.sale?.lang ?? lang, 'saleCancelled') });
  }

  useEffect(() => {
    if (!autoOpen || greeted.current || !desk) return;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(() => {
      greeted.current = true;
      setOpen(true);
      const hello = say(lang, 'welcome');
      setNotes([
        { id: nextId(), role: 'bot', text: hello },
        { id: nextId(), role: 'bot', text: hints(desk, lang, boss) },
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
      let status: string = t('assistReportSent');
      try {
        await deliverReport(token, text);
      } catch {
        status = t('assistReportFailed');
      }
      addNotes({ id: nextId(), role: 'bot', text: `${text}\n\n${status}` });
    } catch {
      addNotes({ id: nextId(), role: 'bot', text: t('assistReportFailed') });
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
                {note.sale && desk && (
                  <SaleCard desk={desk} sale={note.sale}
                    onChange={(patch) => patchSale(note.id, patch)}
                    onConfirm={() => void confirmSale(note)}
                    onCancel={() => cancelSale(note)} />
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

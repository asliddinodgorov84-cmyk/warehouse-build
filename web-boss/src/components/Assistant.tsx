import { FormEvent, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Desk, createSale, deliverReport, findOrCreateParty } from '../api';
import { SaleIntent, ask, hints, isWake, say, spokenUzbek, teamReport, uzForRussianVoice, uzLatin } from '../assistant';
import type { Key, Lang } from '../i18n';
import { usePrefs } from '../prefs';
import { bags, bagsPerTon, inDays, localInput, money } from '../pages/format';
import { Seg, errorText } from './ui';

type SaleState = SaleIntent & { state: 'open' | 'saving' | 'done' | 'cancelled'; due: string; error?: string };
type Note = { id: number; role: 'user' | 'bot'; text: string; sale?: SaleState };

const taps: { label: Key; boss: boolean }[] = [
  { label: 'tapStock', boss: false },
  { label: 'tapSales', boss: false },
  { label: 'tapDebts', boss: true },
  { label: 'tapReport', boss: true },
  { label: 'tapLoaders', boss: true },
  { label: 'tapHints', boss: false },
];

let noteSeq = 0;
const nextId = () => {
  noteSeq += 1;
  return Date.now() * 100 + noteSeq;
};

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
  const [hearing, setHearing] = useState(false);
  const [thinking, setThinking] = useState(false);
  const ear = useRef<any>(null);
  const ctx = useRef({ desk, token, boss, uiLang: lang });
  const speaking = useRef(false);
  const turn = useRef(0);
  const listen = useRef<(() => void) | null>(null);
  const ingest = useRef<(said: string, final: boolean) => void>(() => {});
  const clip = useRef<HTMLAudioElement | null>(null);
  const wakeLatch = useRef(false);
  const greeted = useRef(false);
  const log = useRef<HTMLDivElement | null>(null);
  ctx.current = { desk, token, boss, uiLang: lang };

  useEffect(() => {
    const box = log.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [notes, open]);

  useEffect(() => {
    setNotes((list) => (list.length === 1 && list[0].role === 'bot' && !list[0].sale ? [{ ...list[0], text: say(lang, 'greet') }] : list));
    if (ear.current) ear.current.lang = lang === 'uz' ? 'uz-UZ' : 'ru-RU';
  }, [lang]);

  function speak(text: string, speechLang: Lang) {
    const synth = window.speechSynthesis;
    const mine = ++turn.current;
    speaking.current = true;
    try { ear.current?.abort?.(); } catch { /* the mic closes while the answer is read */ }
    synth?.cancel();
    clip.current?.pause();
    const finish = () => {
      if (turn.current !== mine) return;
      speaking.current = false;
      listen.current?.();
    };
    const browserVoice = () => {
      if (!synth || turn.current !== mine) {
        finish();
        return;
      }
      const clean = (speechLang === 'uz' ? uzForRussianVoice(text) : text.replace(/\n+/g, '. ')).replace(/[ \t]+/g, ' ').trim();
      const voice = new SpeechSynthesisUtterance(clean);
      voice.lang = 'ru-RU';
      voice.rate = speechLang === 'uz' ? 0.85 : 1;
      const voices = synth.getVoices();
      const chosen = voices.find((item) => /милена|milena/i.test(item.name)) || voices.find((item) => item.lang.toLowerCase().startsWith('ru'));
      if (chosen) voice.voice = chosen;
      voice.onend = finish;
      voice.onerror = finish;
      synth.speak(voice);
    };
    if (speechLang !== 'uz') {
      window.setTimeout(browserVoice, 40);
      return;
    }
    // The Uzbek neural voice exists only behind the local Vite server; elsewhere the browser voice reads.
    fetch(`/tts?q=${encodeURIComponent(uzLatin(spokenUzbek(text)))}`)
      .then((res) => {
        if (!res.ok || !String(res.headers.get('content-type') || '').startsWith('audio')) throw new Error('tts');
        return res.blob();
      })
      .then((blob) => {
        if (turn.current !== mine) return;
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        clip.current = audio;
        audio.onended = () => {
          URL.revokeObjectURL(url);
          finish();
        };
        audio.onerror = () => {
          URL.revokeObjectURL(url);
          browserVoice();
        };
        audio.play().catch(() => browserVoice());
      })
      .catch(() => browserVoice());
  }

  function addNotes(...items: Note[]) {
    setNotes((list) => [...list, ...items]);
  }

  async function push(question: string, aloud = false) {
    const text = question.trim();
    if (!text) return;
    setDraft('');
    setOpen(true);
    addNotes({ id: nextId(), role: 'user', text });
    setThinking(true);
    try {
      const reply = await ask(ctx.current, text);
      const sale = reply.draft
        ? { ...reply.draft, state: 'open' as const, due: localInput(inDays(7)) }
        : undefined;
      addNotes({ id: nextId(), role: 'bot', text: reply.text, sale });
      if (aloud) speak(reply.text, reply.lang);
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
      addNotes({
        id: nextId(),
        role: 'bot',
        text: say(lang, 'saleSaved', {
          buyer: sale.buyer.trim(),
          name: String(product.name),
          bags: bags(sale.bags),
          sum: money(sale.bags * sale.priceBag),
          pay: say(lang, sale.credit ? 'credit' : 'paid'),
        }),
      });
      await onChanged?.();
    } catch (err) {
      patchSale(note.id, { state: 'open', error: errorText(err, t('error')) });
    }
  }

  function cancelSale(note: Note) {
    patchSale(note.id, { state: 'cancelled' });
    addNotes({ id: nextId(), role: 'bot', text: say(lang, 'saleCancelled') });
  }

  ingest.current = (said: string, final: boolean) => {
    if (!final && !isWake(said)) return;
    if (!final) {
      if (wakeLatch.current) return;
      wakeLatch.current = true;
    }
    if (final) wakeLatch.current = false;
    if (speaking.current) return;
    void push(said, true);
  };

  useEffect(() => {
    const Ctor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!Ctor) return;
    let stopped = false;
    let hold = false;
    const rec = new Ctor();
    ear.current = rec;
    rec.lang = ctx.current.uiLang === 'uz' ? 'uz-UZ' : 'ru-RU';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 3;
    const kick = () => {
      if (stopped || hold || speaking.current) return;
      try {
        rec.start();
        setHearing(true);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (/already started/i.test(message)) {
          setHearing(true);
          return;
        }
        setHearing(false);
        window.setTimeout(kick, 900);
      }
    };
    rec.onstart = () => setHearing(true);
    rec.onresult = (event: any) => {
      if (speaking.current) return;
      const result = event.results?.[event.results.length - 1];
      if (!result) return;
      const said = String(result[0]?.transcript || '').trim();
      if (!said) return;
      const options: string[] = [];
      for (let i = 0; i < result.length; i += 1) options.push(String(result[i]?.transcript || ''));
      ingest.current(said, Boolean(result.isFinal) || options.some((item) => isWake(item)));
    };
    rec.onerror = (event: any) => {
      const code = String(event?.error || 'unknown');
      if (code === 'language-not-supported' && rec.lang !== 'ru-RU') {
        rec.lang = 'ru-RU';
        window.setTimeout(kick, 30);
        return;
      }
      if (code === 'not-allowed') {
        hold = true;
        setHearing(false);
        return;
      }
      if (code === 'aborted' || code === 'no-speech') return;
      setHearing(false);
    };
    rec.onend = () => {
      setHearing(false);
      if (stopped || hold || speaking.current) return;
      window.setTimeout(kick, 40);
    };
    const prime = () => {
      hold = false;
      kick();
    };
    listen.current = prime;
    const allow = navigator.permissions?.query?.({ name: 'microphone' as PermissionName });
    allow?.then((status) => {
      if (status.state === 'granted') prime();
      status.onchange = () => {
        if (status.state === 'granted') prime();
      };
    }).catch(() => {});
    return () => {
      stopped = true;
      rec.onend = null;
      rec.onerror = null;
      try { rec.stop(); } catch { /* already stopped */ }
    };
  }, []);

  useEffect(() => {
    if (!autoOpen || greeted.current || !desk) return;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(() => {
      greeted.current = true;
      setOpen(true);
      setNotes([{ id: nextId(), role: 'bot', text: `${say(lang, 'greet')}\n\n${hints(desk, lang, boss)}` }]);
    }, still ? 0 : 1900);
    return () => window.clearTimeout(timer);
  }, [autoOpen, desk, lang, boss]);

  function talk() {
    if (listen.current) listen.current();
    else addNotes({ id: nextId(), role: 'bot', text: t('assistNoVoice') });
  }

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
    } catch (err) {
      addNotes({ id: nextId(), role: 'bot', text: errorText(err, t('error')) });
    } finally {
      setThinking(false);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void push(draft);
  }

  const robot = (
    <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true">
      <circle cx="12" cy="3.2" r="1.5" fill="currentColor" />
      <path d="M12 4.6v2.2" stroke="currentColor" strokeWidth="1.8" />
      <rect x="4" y="7" width="16" height="12" rx="4" fill="currentColor" />
      <circle cx="9" cy="12.2" r="1.35" fill="var(--accent-text)" />
      <circle cx="15" cy="12.2" r="1.35" fill="var(--accent-text)" />
      <path d="M9 15.4h6" stroke="var(--accent-text)" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );

  return createPortal(
    <>
      {open && (
        <section className="assist" aria-label={t('assistName')}>
          <header>
            <strong>{t('assistName')}</strong>
            <button type="button" className="btn ghost sm" onClick={() => setOpen(false)}>{t('assistClose')}</button>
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
            <button type="button" className={hearing ? 'assist-mic on' : 'assist-mic'} onClick={talk}>{t('assistVoice')}</button>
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
        onClick={() => {
          if (open) {
            window.speechSynthesis?.cancel();
            clip.current?.pause();
          }
          setOpen((value) => !value);
        }}
      >
        {robot}
      </button>
    </>,
    document.body,
  );
}

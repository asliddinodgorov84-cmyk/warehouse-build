import { FormEvent, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Desk } from '../api';
import { answer, dayReport, isTodayReport, isWake, language, speakUzbek, voiceUzbek, wakeTalk } from '../assistant';
import { deliverReport } from '../api';

type Note = { id: number; role: 'user' | 'bot'; text: string };

const greeting = 'Assalomu alaykum, sizga nima yordam bera olaman?';
const panelGreeting = 'Ассалому алейкум, чем могу помочь?';

const taps = [
  { label: 'Сегодняшний отчёт', ask: 'сегодняшний отчёт' },
  { label: 'Остаток', ask: 'остаток' },
  { label: 'Qoldiq', ask: 'qoldiq' },
  { label: 'Продажи', ask: 'продажи' },
  { label: 'Sotuv', ask: 'sotuv' },
  { label: 'Долги', ask: 'долги' },
  { label: 'Qarz', ask: 'qarz' },
  { label: 'Грузчики', ask: 'грузчики' },
  { label: 'Yukchi', ask: 'yukchi' },
  { label: 'Tap-tap учёт', ask: 'tap-tap учёт' },
  { label: 'Hisobot', ask: 'hisobot' },
];

export function Assistant({ desk, token, autoOpen = false }: { desk: Desk | null; token: string | null; autoOpen?: boolean }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [notes, setNotes] = useState<Note[]>([
    { id: 1, role: 'bot', text: greeting },
  ]);

  const [hearing, setHearing] = useState(false);
  const ear = useRef<any>(null);
  const deskRef = useRef(desk);
  const live = useRef(false);
  const speaking = useRef(false);
  const turn = useRef(0);
  const lastHeard = useRef('');
  const listen = useRef<(() => void) | null>(null);
  const ingest = useRef<(said: string, final: boolean) => void>(() => {});
  const clip = useRef<HTMLAudioElement | null>(null);
  const ready = useRef<HTMLAudioElement | null>(null);
  const wakeLatch = useRef(false);
  const greeted = useRef(false);
  const log = useRef<HTMLDivElement | null>(null);
  deskRef.current = desk;

  useEffect(() => {
    const box = log.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [notes, open]);

  useEffect(() => {
    let drop = false;
    fetch(`/tts?q=${encodeURIComponent(voiceUzbek(greeting))}`)
      .then((res) => (res.ok ? res.blob() : Promise.reject(new Error('tts'))))
      .then((blob) => {
        if (drop) return;
        ready.current = new Audio(URL.createObjectURL(blob));
        ready.current.preload = 'auto';
      })
      .catch(() => {});
    return () => {
      drop = true;
    };
  }, []);

  function uzbekVoice(synth: SpeechSynthesis) {
    const voices = synth.getVoices();
    return voices.find((item) => /милена|milena/i.test(item.name))
      || voices.find((item) => item.lang.toLowerCase().replace('_', '-').startsWith('ru'))
      || null;
  }

  function speak(text: string, lang: 'uz' | 'ru') {
    const synth = window.speechSynthesis;
    const mine = ++turn.current;
    speaking.current = true;
    try { ear.current?.abort?.(); } catch { /* mic closes while the answer is read */ }
    synth?.cancel();
    clip.current?.pause();
    const finish = () => {
      if (turn.current !== mine) return;
      speaking.current = false;
      listen.current?.();
    };
    const milena = () => {
      if (!synth || turn.current !== mine) {
        finish();
        return;
      }
      const clean = (lang === 'uz' ? speakUzbek(text) : text.replace(/[\n]+/g, ' ')).replace(/[ \t]+/g, ' ').trim();
      const chosen = uzbekVoice(synth);
      const voice = new SpeechSynthesisUtterance(clean);
      voice.lang = 'ru-RU';
      voice.rate = 0.82;
      voice.pitch = 1;
      voice.volume = 1;
      if (chosen) voice.voice = chosen;
      voice.onend = finish;
      voice.onerror = finish;
      synth.speak(voice);
    };
    if (lang !== 'uz') {
      window.setTimeout(milena, 40);
      return;
    }
    const clean = voiceUzbek(text);
    if (!clean || turn.current !== mine) {
      finish();
      return;
    }
    const hello = voiceUzbek(greeting);
    const cached = ready.current;
    if (cached && clean.startsWith(hello)) {
      const rest = clean.slice(hello.length).replace(/^[\s.]+/, '');
      const audio = new Audio(cached.src);
      clip.current = audio;
      const restJob = rest
        ? fetch(`/tts?q=${encodeURIComponent(rest)}`).then((res) => {
          if (!res.ok) throw new Error('tts');
          return res.blob();
        })
        : null;
      audio.onended = () => {
        if (!restJob || turn.current !== mine) {
          finish();
          return;
        }
        restJob.then((blob) => {
          if (turn.current !== mine) return;
          const url = URL.createObjectURL(blob);
          const next = new Audio(url);
          clip.current = next;
          next.onended = () => {
            URL.revokeObjectURL(url);
            finish();
          };
          next.onerror = () => {
            URL.revokeObjectURL(url);
            finish();
          };
          next.play().catch(() => finish());
        }).catch(() => finish());
      };
      audio.onerror = () => milena();
      audio.play().catch(() => milena());
      return;
    }
    fetch(`/tts?q=${encodeURIComponent(clean)}`)
      .then((res) => {
        if (!res.ok) throw new Error('tts');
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
          milena();
        };
        audio.play().catch(() => milena());
      })
      .catch(() => milena());
  }

  function push(question: string, aloud = true) {
    const text = question.trim();
    if (!text) return;
    if (isWake(text)) {
      live.current = true;
      setOpen(true);
      const reply = deskRef.current ? wakeTalk(deskRef.current) : 'Assalomu alaykum, sizga nima yordam bera olaman? Malumot hali kelayotti.';
      setNotes((list) => [
        ...list,
        { id: Date.now(), role: 'user', text },
        { id: Date.now() + 1, role: 'bot', text: reply },
      ]);
      setDraft('');
      speak(reply, 'uz');
      return;
    }
    const reply = deskRef.current
      ? answer(deskRef.current, text)
      : language(text) === 'uz'
        ? 'Malumot hali kelayapti.'
        : 'Данные ещё загружаются.';
    setDraft('');
    const report = /hisobot|ҳисобот|отч[её]т|отчет/.test(text.toLowerCase()) && !isTodayReport(text);
    if (report && token) {
      void publish(text, reply, aloud);
      return;
    }
    setNotes((list) => [
      ...list,
      { id: Date.now(), role: 'user', text },
      { id: Date.now() + 1, role: 'bot', text: reply },
    ]);
    if (aloud) speak(reply, language(text));
  }

  async function publish(question: string, reply: string, aloud: boolean) {
    let spoken = reply;
    try {
      await deliverReport(token as string, reply);
      spoken = `${reply}\nHisobot bossga, Hikmatga va Azamga ketdi.`;
    } catch {
      spoken = `${reply}\nHisobot hazir ketmadi.`;
    }
    setNotes((list) => [
      ...list,
      { id: Date.now(), role: 'user', text: question },
      { id: Date.now() + 1, role: 'bot', text: spoken },
    ]);
    if (aloud) speak(spoken, 'uz');
  }

  ingest.current = (said: string, final: boolean) => {
    if (!final && !isWake(said)) return;
    if (!final && isWake(said)) {
      if (wakeLatch.current) return;
      wakeLatch.current = true;
    }
    if (final) wakeLatch.current = false;
    if (speaking.current) return;
    live.current = true;
    setOpen(true);
    push(said, true);
  };

  useEffect(() => {
    const Ctor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!Ctor) return;
    let stopped = false;
    let hold = false;
    const rec = new Ctor();
    ear.current = rec;
    rec.lang = 'uz-UZ';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 3;
    const kick = (why: string) => {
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
        window.setTimeout(() => kick('restart'), 900);
      }
    };
    rec.onstart = () => {
      setHearing(true);
    };
    rec.onresult = (event: any) => {
      if (speaking.current) return;
      const result = event.results?.[event.results.length - 1];
      if (!result) return;
      const options: string[] = [];
      for (let i = 0; i < result.length; i += 1) options.push(String(result[i]?.transcript || ''));
      const said = options.filter(Boolean).join(' ');
      if (!said.trim()) return;
      const final = Boolean(result.isFinal);
      if (final) lastHeard.current = said.trim().toLowerCase();
      ingest.current(said, final || options.some((item) => isWake(item)));
    };
    rec.onerror = (event: any) => {
      const code = String(event?.error || 'unknown');
      if (code === 'language-not-supported' && rec.lang !== 'ru-RU') {
        rec.lang = 'ru-RU';
        window.setTimeout(() => kick('lang'), 30);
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
      window.setTimeout(() => kick('onend'), 40);
    };
    const prime = () => {
      hold = false;
      kick('gesture');
    };
    listen.current = prime;
    document.addEventListener('pointerdown', prime);
    const allow = navigator.permissions?.query?.({ name: 'microphone' as PermissionName });
    allow?.then((status) => {
      if (status.state === 'granted') prime();
      status.onchange = () => {
        if (status.state === 'granted') prime();
      };
    }).catch(() => kick('start'));
    kick('start');
    return () => {
      stopped = true;
      document.removeEventListener('pointerdown', prime);
      rec.onend = null;
      rec.onerror = null;
      try { rec.stop(); } catch { /* already stopped */ }
    };
  }, []);

  useEffect(() => {
    if (!autoOpen || greeted.current) return;
    // Opens after the panel cards and menu have appeared.
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(() => {
      greeted.current = true;
      setOpen(true);
      setNotes([{ id: Date.now(), role: 'bot', text: panelGreeting }]);
      // Browsers may block sound without a click; the text greeting still shows.
      try { speak(panelGreeting, 'ru'); } catch { /* voice is optional */ }
    }, still ? 0 : 1900);
    return () => window.clearTimeout(timer);
  }, [autoOpen]);

  function talk() {
    if (listen.current) listen.current();
    else {
      setOpen(true);
      setNotes((list) => [...list, { id: Date.now(), role: 'bot', text: 'Ovoz hozircha Chrome da. Mikrofonni ruxsat qiling, keyin «Yordamchi» deb ayting.' }]);
    }
  }

  async function sendReport() {
    if (!desk || !token) return;
    const spoken = dayReport(desk, 'uz');
    let line = spoken;
    try {
      await deliverReport(token, spoken);
      line = `${spoken}\nHisobot bossga, Hikmatga va Azamga ketdi.`;
    } catch {
      line = `${spoken}\nHisobot hazir ketmadi.`;
    }
    setNotes((list) => [...list, { id: Date.now(), role: 'bot', text: line }, { id: Date.now() + 1, role: 'bot', text: dayReport(desk, 'ru') }]);
    speak(line, 'uz');
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    push(draft);
  }

  const robot = (
    <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true">
      <circle cx="12" cy="3.2" r="1.5" fill="currentColor" />
      <path d="M12 4.6v2.2" stroke="currentColor" strokeWidth="1.8" />
      <rect x="4" y="7" width="16" height="12" rx="4" fill="currentColor" />
      <circle cx="9" cy="12.2" r="1.35" fill="#f5f5f7" />
      <circle cx="15" cy="12.2" r="1.35" fill="#f5f5f7" />
      <path d="M9 15.4h6" stroke="#f5f5f7" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );

  return createPortal(
    <>
      {open && (
        <section className="assist" aria-label="Помощник склада">
          <header>
            <strong>Помощник</strong>
            <button type="button" className="ghost" onClick={() => setOpen(false)}>Закрыть</button>
          </header>
          <div className="assist-log" ref={log}>
            {notes.map((note) => (
              <p key={note.id} className={note.role}>{note.text}</p>
            ))}
          </div>
          <div className="assist-taps">
            {taps.map((tap) => (
              <button key={tap.label} type="button" onClick={() => push(tap.ask)}>
                {tap.label}
              </button>
            ))}
          </div>
          <form onSubmit={onSubmit}>
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Написать боту"
              aria-label="Вопрос помощнику"
            />
            <button type="button" className={hearing ? 'assist-mic on' : 'assist-mic'} onClick={talk}>
              Говорить
            </button>
            <button type="submit">Отправить</button>
          </form>
          {desk && (
            <button type="button" className="assist-send" onClick={sendReport}>
              Собрать и отправить отчёт
            </button>
          )}
        </section>
      )}
      <button
        type="button"
        className="assist-fab"
        aria-label="Ёрдамчи"
        onClick={() => {
          if (!open) speak(greeting, 'uz');
          else window.speechSynthesis?.cancel();
          setOpen((value) => !value);
        }}
      >
        {robot}
      </button>
    </>,
    document.body,
  );
}

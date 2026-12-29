import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { get } from '../api';
import type { Desk } from '../api';
import { usePill } from '../pill';
import { shownError } from '../tajik';

export type PageProps = {
  desk: Desk;
  token: string;
  boss: boolean;
  onChanged: () => Promise<void> | void;
  toast: (text: string) => void;
};

export function Sheet({ title, onClose, children, menu = false }: { title: string; onClose: () => void; children: ReactNode; menu?: boolean }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return createPortal(
    <div className={menu ? 'sheet-backdrop menu' : 'sheet-backdrop'} onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="panel-head">
          <h2>{title}</h2>
          <button type="button" className="btn ghost sm" onClick={onClose} aria-label="×">×</button>
        </div>
        {children}
      </section>
    </div>,
    document.body,
  );
}

export function useToast(): [ReactNode, (text: string) => void] {
  const [text, setText] = useState('');
  const timer = useRef<number | undefined>(undefined);
  const show = useCallback((next: string) => {
    window.clearTimeout(timer.current);
    setText(next);
    timer.current = window.setTimeout(() => setText(''), 2600);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const node = text ? createPortal(<div className="toast" role="status">{text}</div>, document.body) : null;
  return [node, show];
}

export function Seg<T extends string>({ value, options, onChange, big, label }: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  big?: boolean;
  label?: string;
}) {
  const ref = usePill<HTMLDivElement>(`${value}|${options.map((option) => option.label).join('|')}`);
  return (
    <div className={big ? 'seg big' : 'seg'} role="group" aria-label={label} ref={ref}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={value === option.value ? 'on' : ''}
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

/** Loads one API list for a page; `reload` refetches after a change. */
export function useRemote<T = any>(token: string, path: string | null, fallback: T): [T, boolean, () => Promise<void>] {
  const [data, setData] = useState<T>(fallback);
  const [loading, setLoading] = useState(Boolean(path));
  const reload = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try {
      setData((await get(token, path)) as T);
    } catch {
      setData(fallback);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, path]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return [data, loading, reload];
}

export function errorText(err: unknown, fallback: string) {
  return err instanceof Error && err.message ? shownError(err.message) : fallback;
}

export function Empty({ text }: { text: string }) {
  return <p className="empty">{text}</p>;
}

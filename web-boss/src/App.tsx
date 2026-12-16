import { FormEvent, useEffect, useState } from 'react';
import { BossUser, Desk, clearSession, loadDesk, loadSession, login, saveSession } from './api';
import { Overview } from './pages/Overview';
import { Assistant } from './components/Assistant';

type Page = 'overview' | 'debts' | 'ops' | 'loaders' | 'admin';

const pages: { id: Page; title: string }[] = [
  { id: 'overview', title: 'Обзор' },
  { id: 'debts', title: 'Должники' },
  { id: 'ops', title: 'Операции' },
  { id: 'loaders', title: 'Грузчики' },
  { id: 'admin', title: 'Админ' },
];

function roleTitle(role: string) {
  if (role === 'admin') return 'Администратор';
  if (role === 'manager') return 'Руководитель';
  return role;
}

function Atmosphere() {
  return (
    <div className="aurora" aria-hidden="true">
      <span />
      <span />
      <span />
      <i className="dust" />
    </div>
  );
}

function AdminDesk({ desk, user }: { desk: Desk; user: BossUser }) {
  const stock = desk.stock.reduce((total, row) => total + Number(row.stock_ton || 0), 0);
  return (
    <section className="panel admin-desk">
      <p className="kicker">Сессия</p>
      <h2>{user.full_name}</h2>
      <p className="muted">{user.username} · {roleTitle(user.role)}</p>
      <div className="roster">
        <article>
          <span>Остаток</span>
          <strong>{stock.toFixed(3)} т</strong>
        </article>
        <article>
          <span>Продажи</span>
          <strong>{desk.sales.filter((row) => row.status !== 'cancelled').length}</strong>
        </article>
        <article>
          <span>Просрочено</span>
          <strong>{desk.overdue.length}</strong>
        </article>
      </div>
      <h2>Кто в системе</h2>
      <ul className="people">
        {desk.admins.length === 0 && <li>Активных администраторов нет</li>}
        {desk.admins.map((row) => (
          <li key={String(row.label || row.full_name)}>
            <b>{row.full_name || '—'}</b>
            <span>{row.is_active ? 'на линии' : 'не в смене'} · {row.label || 'админ'}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function App() {
  const saved = loadSession();
  const [user, setUser] = useState<BossUser | null>(saved?.user ?? null);
  const [token, setToken] = useState<string | null>(saved?.token ?? null);
  const [desk, setDesk] = useState<Desk | null>(null);
  const [page, setPage] = useState<Page>('overview');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) return;
    setBusy(true);
    loadDesk(token)
      .then((data) => {
        setDesk(data);
        setError('');
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setBusy(false));
  }, [token]);

  async function onLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError('');
    setBusy(true);
    try {
      const payload = await login(String(form.get('username') || ''), String(form.get('password') || ''));
      saveSession(payload.token, payload.user);
      setToken(payload.token);
      setUser(payload.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка входа');
    } finally {
      setBusy(false);
    }
  }

  function onLogout() {
    clearSession();
    setToken(null);
    setUser(null);
    setDesk(null);
    setPage('overview');
    setError('');
  }

  if (!token || !user) {
    return (
      <div className="login">
        <Atmosphere />
        <form onSubmit={onLogin}>
          <p className="kicker">Склад · командный вход</p>
          <h1>Руководитель</h1>
          <p className="muted">Остаток, продажи и просроченные долги.</p>
          <input name="username" placeholder="Логин" autoComplete="username" />
          <input name="password" placeholder="Пароль" type="password" autoComplete="current-password" />
          {error && <p className="err">{error}</p>}
          <button disabled={busy}>{busy ? 'Вход…' : 'Войти'}</button>
        </form>
        <Assistant desk={null} token={null} />
      </div>
    );
  }

  return (
    <div className="app">
      <Atmosphere />
      <div className="top">
        <div>
          <p className="kicker">Склад · {roleTitle(user.role)}</p>
          <h1>{user.full_name}</h1>
          <p className="muted">{busy ? 'Обновление данных' : 'Остаток, продажи, долги'}</p>
        </div>
        <button className="ghost" onClick={onLogout}>Выйти</button>
      </div>
      {error && <p className="err">{error}</p>}
      <div className="stage">
        {desk && <Overview desk={desk} />}
        {!desk && <p className="muted">Загрузка склада…</p>}
      </div>
      <Assistant desk={desk} token={token} />
    </div>
  );
}

import { FormEvent, ReactNode, useCallback, useEffect, useState } from 'react';
import { BossUser, Desk, clearSession, isBoss, loadDesk, loadSession, loadSettings, login, logout, saveSession } from './api';
import { Overview } from './pages/Overview';
import { Stock } from './pages/Stock';
import { Receipts } from './pages/Receipts';
import { Sales } from './pages/Sales';
import { Debts } from './pages/Debts';
import { Reports } from './pages/Reports';
import { WriteOffs } from './pages/WriteOffs';
import { Inventory } from './pages/Inventory';
import { Clients } from './pages/Clients';
import { Loaders } from './pages/Loaders';
import { History } from './pages/History';
import { Journal } from './pages/Journal';
import { Assistant } from './components/Assistant';
import { Bell } from './components/Bell';
import { ErrorCatch } from './components/ErrorCatch';
import { Logo } from './components/Logo';
import { LoginLogo } from './components/LoginLogo';
import { InstallButton } from './components/InstallButton';
import { usePill, useScrolled } from './pill';
import { Settings } from './components/Settings';
import { Toggles } from './components/Toggles';
import { PageProps, useToast } from './components/ui';
import { usePrefs } from './prefs';
import type { Key } from './i18n';
import { shownError, tajikAccount } from './tajik';
import { syncPushLang } from './pushLang';

type Page = 'overview' | 'stock' | 'receipts' | 'sales' | 'debts' | 'reports' | 'writeoffs' | 'inventory' | 'clients' | 'loaders' | 'history' | 'journal';

function readHashRoute(): { page?: Page; day?: string } {
  const raw = window.location.hash.replace(/^#\/?/, '');
  if (!raw) return {};
  const [path, query = ''] = raw.split('?');
  const params = new URLSearchParams(query);
  const day = params.get('day') || undefined;
  if (path === 'reports') return { page: 'reports', day };
  return day ? { day } : {};
}

const pages: { id: Page; title: Key; boss: boolean; render: (props: PageProps & { name: string; reportDay?: string }) => ReactNode }[] = [
  { id: 'overview', title: 'navOverview', boss: true, render: (p) => <Overview desk={p.desk} name={p.name} token={p.token} /> },
  { id: 'stock', title: 'navStock', boss: false, render: (p) => <Stock {...p} /> },
  { id: 'receipts', title: 'navReceipts', boss: false, render: (p) => <Receipts {...p} /> },
  { id: 'sales', title: 'navSales', boss: false, render: (p) => <Sales {...p} /> },
  { id: 'debts', title: 'navDebts', boss: true, render: (p) => <Debts {...p} /> },
  { id: 'reports', title: 'navReports', boss: true, render: (p) => <Reports {...p} reportDay={p.reportDay} /> },
  { id: 'writeoffs', title: 'navWriteoffs', boss: true, render: (p) => <WriteOffs {...p} /> },
  { id: 'inventory', title: 'navInventory', boss: true, render: (p) => <Inventory {...p} /> },
  { id: 'clients', title: 'navClients', boss: true, render: (p) => <Clients {...p} /> },
  { id: 'loaders', title: 'navLoaders', boss: true, render: (p) => <Loaders desk={p.desk} token={p.token} /> },
  { id: 'history', title: 'navHistory', boss: false, render: (p) => <History {...p} /> },
  { id: 'journal', title: 'navJournal', boss: true, render: (p) => <Journal {...p} /> },
];

function TopBar({ children }: { children: ReactNode }) {
  const scrolled = useScrolled();
  return <header className={scrolled ? 'topbar scrolled' : 'topbar'}>{children}</header>;
}

function Dock({ label, active, children }: { label: string; active: string; children: ReactNode }) {
  const ref = usePill<HTMLElement>(active);
  return <nav className="dock" aria-label={label} ref={ref}>{children}</nav>;
}

function Backdrop() {
  return (
    <div className="bg-drift" aria-hidden="true">
      <span />
      <span />
      <span />
    </div>
  );
}

export default function App() {
  const { t, lang } = usePrefs();
  const saved = loadSession();
  const [user, setUser] = useState<BossUser | null>(saved?.user ?? null);
  const [token, setToken] = useState<string | null>(saved?.token ?? null);
  const [desk, setDesk] = useState<Desk | null>(null);
  const hashStart = readHashRoute();
  const [page, setPage] = useState<Page>(hashStart.page || (isBoss(saved?.user) ? 'overview' : 'sales'));
  const [reportDay, setReportDay] = useState<string | undefined>(hashStart.day);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [waking, setWaking] = useState(false);
  const [toastNode, toast] = useToast();
  const signedIn = Boolean(token && user);
  const boss = isBoss(user);
  const entered = signedIn && Boolean(desk);
  const visiblePages = pages.filter((item) => boss || !item.boss);

  const openDayReport = useCallback((day: string) => {
    setReportDay(day);
    setPage('reports');
    window.location.hash = `#/reports?day=${day}`;
  }, []);

  useEffect(() => {
    document.body.dataset.screen = signedIn ? 'panel' : 'login';
  }, [signedIn]);

  useEffect(() => {
    if (!token || !boss || !desk) return;
    let alive = true;
    loadSettings(token).then((settings) => {
      if (alive && !settings.loader_rate_per_bag) setSettingsOpen(true);
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [token, boss, desk]);

  useEffect(() => {
    if (signedIn) return;
    let alive = true;
    const slow = window.setTimeout(() => {
      if (alive) setWaking(true);
    }, 400);
    fetch('/health', { cache: 'no-store' })
      .catch(() => undefined)
      .finally(() => {
        window.clearTimeout(slow);
        if (alive) setWaking(false);
      });
    return () => {
      alive = false;
      window.clearTimeout(slow);
    };
  }, [signedIn]);

  useEffect(() => {
    const onHash = () => {
      const route = readHashRoute();
      if (route.page && (boss || route.page === 'sales' || route.page === 'stock' || route.page === 'receipts' || route.page === 'history')) setPage(route.page);
      if (route.day) {
        setReportDay(route.day);
        if (boss) setPage('reports');
      }
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [boss]);

  const refresh = useCallback(async () => {
    if (!token) return;
    setBusy(true);
    try {
      setDesk(await loadDesk(token, boss));
      setError('');
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      if (/нужен вход|unauthor/i.test(message)) {
        clearSession();
        setToken(null);
        setUser(null);
        setDesk(null);
        return;
      }
      setError(shownError(message) || t('error'));
    } finally {
      setBusy(false);
    }
  }, [token, boss, t]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (token && boss) void syncPushLang(token);
  }, [token, boss, lang]);

  useEffect(() => {
    if (!token) return;
    const idleMs = 45 * 60 * 1000;
    let timer = 0;
    const leave = () => {
      void logout(token);
      clearSession();
      setToken(null);
      setUser(null);
      setDesk(null);
    };
    const arm = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(leave, idleMs);
    };
    const events = ['pointerdown', 'keydown', 'touchstart'] as const;
    events.forEach((name) => window.addEventListener(name, arm));
    arm();
    return () => {
      window.clearTimeout(timer);
      events.forEach((name) => window.removeEventListener(name, arm));
    };
  }, [token]);

  async function onLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError('');
    setBusy(true);
    try {
      const payload = await login(String(form.get('username') || ''), String(form.get('password') || ''));
      saveSession(payload.token, payload.user);
      setLeaving(true);
      window.setTimeout(() => {
        setLeaving(false);
        setBusy(false);
        setShowPassword(false);
        setPage(isBoss(payload.user) ? 'overview' : 'sales');
        setToken(payload.token);
        setUser(payload.user);
      }, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 420);
    } catch {
      setError(t('loginFailed'));
      setBusy(false);
    }
  }

  function onLogout() {
    if (token) void logout(token);
    clearSession();
    setToken(null);
    setUser(null);
    setDesk(null);
    setError('');
  }

  if (!token || !user) {
    return (
      <>
        <div className={`login${leaving ? ' login-leave' : ''}`}>
          <Backdrop />
          <div className="login-top"><InstallButton /><Toggles /></div>
          <div className="login-brand">
            <LoginLogo size={68} />
            <p>{t('brand')}</p>
            <span>{t('brandSub')}</span>
          </div>
          <form className="login-sheet" onSubmit={onLogin}>
            <h1>{t('signInTitle')}</h1>
            <p className="muted">{t('signInHint')}</p>
            {waking && (
              <p className="login-wake" role="status">
                <i className="btn-spin" aria-hidden="true" />
                {t('serverWaking')}
              </p>
            )}
            <label className="field" htmlFor="login-username">
              <span>{t('login')}</span>
              <input id="login-username" name="username" autoComplete="username" required />
            </label>
            <div className="field">
              <label htmlFor="login-password">{t('password')}</label>
            <div className="password-field">
              <input
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
              />
              <button
                type="button"
                className="password-toggle"
                aria-label={showPassword ? t('hidePassword') : t('showPassword')}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((open) => !open)}
              >
                {showPassword ? (
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3 3l18 18" />
                    <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
                    <path d="M9.9 5.1A10.8 10.8 0 0 1 12 5c5 0 9.3 3.1 11 7.5a12.3 12.3 0 0 1-4.2 5.1" />
                    <path d="M6.1 6.1A12.4 12.4 0 0 0 1 12.5C2.7 16.9 7 20 12 20a10.8 10.8 0 0 0 4.3-.9" />
                  </svg>
                ) : (
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M1 12.5C2.7 8.1 7 5 12 5s9.3 3.1 11 7.5C21.3 16.9 17 20 12 20S2.7 16.9 1 12.5Z" />
                    <circle cx="12" cy="12.5" r="3" />
                  </svg>
                )}
              </button>
            </div>
            </div>
            {error && <p className="err">{error}</p>}
            <button className="btn wide" disabled={busy} aria-busy={busy}>
              {busy ? <><i className="btn-spin" aria-hidden="true" />{t('signingIn')}</> : t('signIn')}
            </button>
            <p className="login-forgot">{t('forgotPassword')}</p>
          </form>
        </div>
        <Assistant desk={null} token={null} />
      </>
    );
  }

  const current = visiblePages.find((item) => item.id === page) ?? visiblePages[0];
  const name = lang === 'tg' ? tajikAccount(user.full_name) : lang === 'uz' && user.full_name === 'Руководитель' ? t('roleBoss') : lang === 'uz' && user.full_name === 'Продавец' ? t('roleSeller') : user.full_name;
  const props: PageProps & { name: string; reportDay?: string } = {
    desk: desk as Desk, token, boss, onChanged: refresh, toast, name, reportDay,
  };

  return (
    <>
      {toastNode}
      <div className="app app-enter">
        <Backdrop />
        <TopBar>
          <div className="brand-mark">
            <Logo size={30} />
            <b>{t('brand')}</b>
            <span>{[name, boss ? t('roleBoss') : t('roleSeller')].filter((v, i, all) => all.indexOf(v) === i).join(' · ')}{busy ? ` · ${t('updating')}` : ''}</span>
          </div>
          <div className="top-actions">
            <InstallButton compact />
            {boss && (
              <Bell desk={desk} token={token} onChanged={refresh} toast={toast} onOpenReport={openDayReport} />
            )}
            {boss && (
              <button type="button" className="icon-btn" aria-label={t('settingsTitle')} title={t('settingsTitle')} onClick={() => setSettingsOpen(true)}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="3" />
                  <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
                </svg>
              </button>
            )}
            <Toggles />
            <button type="button" className="btn ghost sm logout-btn" onClick={onLogout}>{t('logout')}</button>
          </div>
        </TopBar>
        {boss && <Settings token={token} open={settingsOpen} onClose={() => setSettingsOpen(false)} toast={toast} />}
        <main className="stage">
          {error && <p className="err">{error}</p>}
          {entered && desk && <ErrorCatch key={current.id}>{current.render(props)}</ErrorCatch>}
          {!desk && <p className="muted">{t('loading')}</p>}
        </main>
        {entered && (
          <Dock label={t('menu')} active={`${current.id}|${lang}`}>
            {visiblePages.map((item) => (
              <button key={item.id} type="button" className={current.id === item.id ? 'on' : ''} onClick={() => setPage(item.id)}>
                {t(item.title)}
              </button>
            ))}
          </Dock>
        )}
        <Assistant desk={desk} token={token} boss={boss} onChanged={refresh} />
      </div>
    </>
  );
}

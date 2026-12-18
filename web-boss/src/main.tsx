import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ErrorCatch } from './components/ErrorCatch';
import './install';
import { InstallPage } from './pages/Install';
import { PrefsProvider } from './prefs';
import './styles.css';

// The install page opens without signing in, so the boss can scan it from any screen.
const installRoute = /^\/install\/?$/.test(window.location.pathname);

const rootEl = document.getElementById('root');

function markBooted() {
  try {
    (window as unknown as { __markAppBooted?: () => void }).__markAppBooted?.();
  } catch {
    /* boot marker must never break the app */
  }
}

if (!rootEl) {
  document.getElementById('boot-fail')?.classList.add('show');
} else {
  try {
    ReactDOM.createRoot(rootEl).render(
      <React.StrictMode>
        <ErrorCatch>
          <PrefsProvider>
            {installRoute ? <InstallPage /> : <App />}
          </PrefsProvider>
        </ErrorCatch>
      </React.StrictMode>,
    );
    markBooted();
  } catch {
    document.getElementById('boot-fail')?.classList.add('show');
  }
}

// Service worker: skip in Vite dev so HMR is not trapped; enable for preview/prod.
// A new release takes over at once and the open page reloads one time to pick it up.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return;
    reloaded = true;
    window.location.reload();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then((registration) => {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') registration.update().catch(() => {});
      });
    }).catch(() => {
      /* offline cache is optional — site must still open */
    });
  });
}

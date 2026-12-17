import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ErrorCatch } from './components/ErrorCatch';
import { PrefsProvider } from './prefs';
import './styles.css';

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
            <App />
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
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      /* offline cache is optional — site must still open */
    });
  });
}

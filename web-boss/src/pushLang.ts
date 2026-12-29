import { send } from './api';
import type { Lang } from './i18n';

// Push texts leave the server, so the server has to know that the boss chose Tajik.
// Nothing is sent until someone switches to Tajik or back from it.
const PENDING = 'wh_push_lang';
const pushOf = (lang: Lang) => (lang === 'tg' ? 'tg' : 'ru');

export function markPushLang(before: Lang, next: Lang) {
  if (pushOf(before) === pushOf(next)) return;
  try { localStorage.setItem(PENDING, pushOf(next)); } catch { /* private mode */ }
}

let queue: Promise<void> = Promise.resolve();

/** Sends a pending choice; on failure it waits for the next sign-in. */
export function syncPushLang(token: string) {
  queue = queue.then(async () => {
    try {
      const lang = localStorage.getItem(PENDING);
      if (!lang) return;
      await send(token, 'POST', '/push-lang', { lang });
      if (localStorage.getItem(PENDING) === lang) localStorage.removeItem(PENDING);
    } catch { /* retried later */ }
  });
  return queue;
}

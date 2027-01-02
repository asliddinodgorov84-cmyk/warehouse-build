#!/usr/bin/env node
/**
 * Opens the warehouse site, signs in, walks every page, and records
 * screenshots, a video, and a list of errors.
 *
 * Credentials come from the environment or a local .env file.
 * Saving forms is off unless ALLOW_MUTATIONS=1.
 */
import { chromium } from 'playwright';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');

const LOGOUT = ['Выйти', 'Чиқиш', 'Хуруҷ'];
const MUTATING = [
  'Сохранить', 'Сақлаш', 'Сабт кардан',
  'Подтвердить', 'Тасдиқлаш', 'Тасдиқ',
  'Принять оплату', 'Тўловни қабул қилиш', 'Қабули пардохт', 'Пардохтро қабул кардан',
  'Сохранить подсчёт', 'Санашни сақлаш', 'Шуморро сабт кардан', 'Шумораро сабт кардан',
  'Поправить учёт по факту', 'Ҳисобни ҳақиқий миқдорга тўғрилаш', 'Ҳисобро ислоҳ кардан',
  'Отправить', 'Юбориш', 'Фиристодан',
  'Хонда шуд', 'Прочитано', 'Ўқилди',
];

function loadEnvFile(file) {
  if (!existsSync(file)) return;
  return readFile(file, 'utf8').then((text) => {
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq < 1) continue;
      const key = trimmed.slice(0, eq).trim();
      let value = trimmed.slice(eq + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      if (process.env[key] === undefined) process.env[key] = value;
    }
  });
}

function flag(name) {
  return process.env[name] === '1' || process.env[name] === 'true';
}

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function isLiveHost(url) {
  try {
    return new URL(url).hostname.endsWith('onrender.com');
  } catch {
    return false;
  }
}

function looksMutating(label) {
  const text = label.replace(/\s+/g, ' ').trim();
  return MUTATING.some((item) => text === item || text.includes(item));
}

async function main() {
  await loadEnvFile(path.join(here, '.env'));
  await loadEnvFile(path.join(repoRoot, '.env'));

  const baseUrl = (process.env.BASE_URL || 'https://warehouse-boss.onrender.com').replace(/\/$/, '');
  const loginName = process.env.WAREHOUSE_LOGIN || process.env.LOGIN || '';
  const password = process.env.WAREHOUSE_PASSWORD || process.env.LOGIN_PASSWORD || '';
  const allowMutations = flag('ALLOW_MUTATIONS');
  const errors = [];
  const note = (message) => {
    errors.push(message);
    console.error(`ошибка: ${message}`);
  };

  if (!loginName || !password) {
    console.error('Нет логина или пароля. Задайте WAREHOUSE_LOGIN и WAREHOUSE_PASSWORD в scripts/site-check/.env.');
    process.exit(2);
  }
  if (allowMutations && isLiveHost(baseUrl) && !flag('ALLOW_LIVE_MUTATIONS')) {
    console.error('Сохранение на живом складе выключено. Для записи на onrender.com нужны ALLOW_MUTATIONS=1 и ALLOW_LIVE_MUTATIONS=1.');
    process.exit(2);
  }

  const outDir = path.join(here, 'artifacts', stamp());
  await mkdir(outDir, { recursive: true });

  const browser = await chromium.launch({
    headless: true,
    channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome',
  });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    recordVideo: { dir: outDir, size: { width: 1280, height: 800 } },
    locale: 'ru-RU',
  });
  const page = await context.newPage();

  page.on('pageerror', (err) => note(`скрипт страницы: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') note(`консоль: ${msg.text()}`);
  });
  page.on('requestfailed', (req) => {
    const failure = req.failure()?.errorText || 'запрос не выполнен';
    if (failure === 'net::ERR_ABORTED') return;
    note(`сеть: ${req.method()} ${req.url()} — ${failure}`);
  });
  page.on('response', (res) => {
    const status = res.status();
    if (status < 400) return;
    const url = res.url();
    if (url.includes('/favicon') || url.endsWith('.map')) return;
    note(`ответ ${status}: ${res.request().method()} ${url}`);
  });
  page.on('dialog', (dialog) => dialog.dismiss().catch(() => {}));

  const shot = async (name) => {
    const file = path.join(outDir, `${name}.png`);
    await page.screenshot({ path: file, fullPage: true });
    return file;
  };

  const visibleErrors = async (where) => {
    const texts = await page.locator('.err, .boot-fail').allTextContents();
    for (const text of texts.map((item) => item.trim()).filter(Boolean)) {
      note(`${where}: ${text}`);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
    if (overflow) note(`${where}: страница шире экрана`);
  };

  try {
    await page.goto(baseUrl + '/', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForSelector('input[name="username"]', { timeout: 60000 });
    await page.waitForTimeout(1600);
    await shot('01-login');

    const eye = page.locator('.password-toggle');
    if (await eye.count()) {
      await eye.click();
      await eye.click();
    }

    await page.fill('input[name="username"]', loginName);
    await page.fill('input[name="password"]', password);
    await page.locator('form.login-sheet button[type="submit"], form.login-sheet button.btn').first().click();

    const dock = page.locator('.dock');
    try {
      await dock.waitFor({ state: 'visible', timeout: 30000 });
    } catch {
      await shot('02-login-failed');
      const loginError = (await page.locator('.err').allTextContents()).join(' ').trim();
      note(loginError ? `вход не выполнен: ${loginError}` : 'вход не выполнен: меню не появилось');
      throw new Error('login failed');
    }
    await page.waitForTimeout(800);
    await shot('02-after-login');
    await visibleErrors('после входа');

    for (const lang of ['Рус', 'Ўзб', 'Тоҷ']) {
      const button = page.locator('.toggles .seg button', { hasText: lang });
      if (await button.count()) {
        await button.click();
        await page.waitForTimeout(250);
      }
    }
    const theme = page.locator('.top-actions .icon-btn').last();
    if (await theme.count()) {
      await theme.click();
      await page.waitForTimeout(400);
      await shot('03-theme');
      await theme.click();
      await page.waitForTimeout(400);
    }

    const settings = page.locator('button[aria-label="Настройки"], button[aria-label="Созламалар"], button[aria-label="Танзимот"]');
    if (await settings.count()) {
      await settings.first().click();
      await page.waitForTimeout(400);
      await shot('04-settings');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
    }

    const bell = page.locator('.top-actions .icon-btn').first();
    if (await page.locator('.top-actions .badge, .top-actions .icon-btn').count()) {
      await bell.click().catch(() => {});
      await page.waitForTimeout(400);
      await shot('05-bell');
      await page.keyboard.press('Escape');
    }

    const pages = page.locator('.dock button');
    const pageCount = await pages.count();
    if (!pageCount) note('нижнее меню пустое');

    for (let i = 0; i < pageCount; i += 1) {
      const button = pages.nth(i);
      const title = ((await button.textContent()) || `page-${i}`).trim();
      await button.click();
      await page.waitForTimeout(700);
      const slug = String(i + 1).padStart(2, '0');
      await shot(`10-${slug}-${title.replace(/[^\p{L}\p{N}]+/gu, '-')}`);
      await visibleErrors(title);
      await exercisePage(page, title, allowMutations, note, shot, slug);
    }

    const assistant = page.locator('.assist-fab');
    if (await assistant.count()) {
      await assistant.click();
      await page.waitForTimeout(500);
      await shot('20-assistant');
      const ask = page.locator('.assist input');
      if (await ask.count()) {
        await ask.fill('проверка');
        if (allowMutations) {
          await page.locator('.assist button[type="submit"], .assist-send').first().click();
          await page.waitForTimeout(1200);
        }
      }
      await page.keyboard.press('Escape');
      await page.locator('.assist header button').first().click().catch(() => {});
    }

    const logout = page.locator('.top-actions button', { hasText: new RegExp(LOGOUT.join('|')) });
    if (await logout.count()) {
      await logout.first().click();
      await page.waitForSelector('input[name="username"]', { timeout: 15000 });
      await shot('30-logout');
    } else {
      note('кнопка выхода не найдена');
    }
  } catch (err) {
    if (!(err instanceof Error) || err.message !== 'login failed') {
      note(err instanceof Error ? err.message : String(err));
      await shot('99-crash').catch(() => {});
    }
  }

  const video = page.video();
  await context.close();
  await browser.close();
  const videoPath = video ? await video.path() : '';

  const report = [
    `Сайт: ${baseUrl}`,
    `Сохранение форм: ${allowMutations ? 'включено' : 'выключено'}`,
    `Скриншоты и видео: ${outDir}`,
    videoPath ? `Видео: ${videoPath}` : 'Видео: не записалось',
    errors.length ? `Найдено ошибок: ${errors.length}` : 'Ошибок не найдено',
    ...errors.map((item, index) => `${index + 1}. ${item}`),
  ].join('\n');
  await writeFile(path.join(outDir, 'report.txt'), report + '\n');
  console.log(report);
  process.exit(errors.length ? 1 : 0);
}

async function exercisePage(page, title, allowMutations, note, shot, slug) {
  const fields = page.locator('main input:visible, main select:visible, main textarea:visible');
  const fieldCount = await fields.count();
  for (let i = 0; i < fieldCount; i += 1) {
    const field = fields.nth(i);
    const tag = await field.evaluate((el) => el.tagName.toLowerCase());
    const type = (await field.getAttribute('type')) || '';
    if (type === 'hidden' || type === 'checkbox' || type === 'radio' || type === 'file') continue;
    const current = await field.inputValue().catch(() => '');
    if (current) continue;
    if (tag === 'select') {
      const options = await field.locator('option').count();
      if (options > 1) await field.selectOption({ index: 1 }).catch(() => {});
      continue;
    }
    const sample = type === 'number' || type === 'date' || type === 'datetime-local' ? '' : 'проверка';
    if (type === 'number') await field.fill('1').catch(() => {});
    else if (sample) await field.fill(sample).catch(() => {});
  }

  const buttons = page.locator('main button:visible, main .btn:visible');
  const count = await buttons.count();
  const seen = new Set();
  for (let i = 0; i < count; i += 1) {
    const button = buttons.nth(i);
    const label = ((await button.innerText().catch(() => '')) || (await button.getAttribute('aria-label')) || '').trim();
    const disabled = await button.isDisabled().catch(() => true);
    if (disabled) continue;
    const key = `${label}|${i}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (LOGOUT.includes(label)) continue;
    if (!allowMutations && (looksMutating(label) || (await button.getAttribute('type')) === 'submit')) continue;
    try {
      await button.click({ timeout: 3000 });
      await page.waitForTimeout(350);
    } catch (err) {
      note(`${title}: кнопка «${label || 'без подписи'}» не нажалась`);
    }
    if (await page.locator('.sheet-backdrop').count()) {
      await page.keyboard.press('Escape');
      await page.locator('.sheet-backdrop').click({ position: { x: 4, y: 4 } }).catch(() => {});
      await page.waitForTimeout(200);
    }
  }
  await shot(`11-${slug}-after-clicks`);
  const leftover = await page.locator('main .err').allTextContents();
  for (const text of leftover.map((item) => item.trim()).filter(Boolean)) {
    note(`${title}: ${text}`);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

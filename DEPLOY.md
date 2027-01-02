# Запуск, проверка и деплой склада

Склад — это API на Go и PostgreSQL 16. Телефон босса (Expo) ходит в тот же API. Операторский стол открывается в браузере с того же адреса, что и API.

Два входа: `boss` — руководитель, видит всё; `admin` — продавец, видит только продажи и остатки без закупочных цен. Пароли задаются переменными `BOSS_PASSWORD` и `ADMIN_PASSWORD`. Если они пустые, оба входа берут `LOGIN_PASSWORD`, чтобы старый деплой продолжал пускать. В коде пароля нет. На новой базе без пароля сервер не стартует. Руководитель может добавить продавца с отдельным логином через `POST /api/v1/staff`.

`GET /health` возвращает `status`, `time` и `commit` (`RENDER_GIT_COMMIT`, иначе `GIT_COMMIT`, иначе `dev`).

Бесплатный тариф Render усыпляет сервер. Постоянная работа требует платного тарифа или VPS; это не включается само.

Ежедневная копия базы: `scripts/backup.sh`. Файл пишется в `BACKUP_DIR`. Выгрузка наружу идёт только когда задан `BACKUP_S3_URI` и установлен `aws`. Без этих переменных внешнее хранилище не подключается.

## Локальный запуск

На чистой машине, когда порты 5432 и 8080 свободны:

```bash
cd /Users/asliddin/warehouse-build
docker compose up -d --build
curl -s http://localhost:8080/health
```

Если 5432 или 8080 уже заняты другим проектом:

```bash
cd /Users/asliddin/warehouse-build
bash scripts/up.sh
curl -s http://localhost:8090/health
```

`scripts/up.sh` поднимает контейнеры `boss-db` и `boss-api`. API слушает порт 8090, база публикуется на 54330. Интервал проверки долгов задаётся переменной `DEBT_CHECK_INTERVAL` (по умолчанию `1m`).

Телефон босса:

```bash
cd /Users/asliddin/mobile
# в .env: EXPO_PUBLIC_API_URL=http://localhost:8090
npx expo start
```

На эмуляторе Android адрес API — `http://10.0.2.2:8090`, не `localhost`. Вход в приложении: `boss` и пароль из `LOGIN_PASSWORD`.

## Тестовый сценарий

Скрипт проходит цепочку на живом API:

1. Приход 4 т арматуры. Коэффициент 50 шт/т, поэтому в документе 200 шт и сумма 4000.
2. Продажа 1 т по 1800. Долг на сегодня **15:00** (+05): 1 т, 50 шт, 1800. До 15:00 воркер его не помечает.
3. Остаток 3 т / 150 шт.
4. Регистрация телефона и второй долг со сроком в прошлом. Ближайший тик воркера (не дольше минуты) пишет в лог `Срок возврата долга наступил` и ставит `reminded_at`, чтобы не слать то же уведомление каждую минуту.
5. Смена грузчика 09:00–13:00, 2 т, ставка 80 за тонну и 25 за час. Ожидание: 4 ч, 100 шт, заработок **260** (2×80 + 4×25).

```bash
cd /Users/asliddin/warehouse-build
LOGIN_PASSWORD='…' API=http://localhost:8090 API_CONTAINER=boss-api python3 scripts/scenario.py
```

Пока часы не дошли до 15:00, долг из шага 2 остаётся открытым. В 15:00 тот же воркер отправит по нему такое же уведомление на зарегистрированные телефоны.

Лог уведомления:

```bash
docker logs boss-api | grep "PUSH NOTIFICATION"
```

Пока `PUSH_PROVIDER=mock`, текст уведомления только в логе контейнера. На телефон оно уйдёт после смены провайдера на `firebase` или `telegram`.

## Деплой сервера

Нужны Docker и открытый порт API (в compose это 8080).

```bash
cd /Users/asliddin/warehouse-build
docker compose up -d --build
```

Обязательные переменные сервиса `app` в `docker-compose.yml`:

| Переменная | Назначение |
| --- | --- |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_SSLMODE` | Подключение к Postgres |
| `SERVER_HOST`, `SERVER_PORT` | Адрес внутри контейнера, обычно `0.0.0.0` и `8080` |
| `PUSH_PROVIDER` | `mock`, `firebase`, `onesignal` или `telegram` |
| `PUSH_API_KEY`, `PUSH_APP_ID` | Ключ FCM или OneSignal |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Если провайдер `telegram` |
| `DEBT_CHECK_INTERVAL` | Как часто искать наступившие сроки, например `1m` |
| `WORKER_BATCH_SIZE` | Сколько долгов забирать за один проход |

Перед выкладкой смените пароль Postgres и задайте `LOGIN_PASSWORD` в окружении сервера.

Когда остаток марки падает ниже минимума, воркер один раз шлёт владельцу «Остаток ниже минимума» (провайдеры `firebase`, `onesignal`, `telegram`). При `mock`/`record` уведомление видно только под колокольчиком на сайте.

Схема создаётся из `warehouse_schema.sql` при первом старте пустого тома Postgres. Повторный `docker compose up` уже существующую базу не перезаписывает.

Проверка после выкладки:

```bash
curl -s http://SERVER:8080/health
LOGIN_PASSWORD='…' API=http://SERVER:8080 API_CONTAINER=warehouse-api python3 scripts/scenario.py
```

Имя контейнера в compose — `warehouse-api`.

Обновление версии:

```bash
docker compose up -d --build
docker compose logs -f app
```

## Деплой телефона босса

В `.env` приложения укажите внешний адрес API без суффикса `/api/v1`:

```
EXPO_PUBLIC_API_URL=https://warehouse.example.com
```

Сборка через EAS (нужен аккаунт Expo и `eas-cli`):

```bash
cd /Users/asliddin/mobile
npx eas build --platform android
npx eas build --platform ios
```

Для боевых push в `app.json` нужен `extra.eas.projectId`, а на сервере `PUSH_PROVIDER=firebase` и ключ FCM. Токен телефона приложение само отправляет на `POST /api/v1/devices` после входа. Локальное напоминание на iOS и Android ставится на `due_at` долга.

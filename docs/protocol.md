[← Архитектура](architecture.md) · [К README](../README.ru.md) · [Безопасность →](security.md)

# Протокол v0.1 — черновик

> **Статус: черновик v0.1.** Транспорт закреплён: REST + SSE. Формальная спецификация первого сценария (скан, лента кассы, начисление) — в [`packages/protocol/openapi/openapi.yaml`](../packages/protocol/openapi/openapi.yaml), остальные части переносятся туда по мере реализации. Этот документ задаёт смысл протокола.

## Общее

- Базовый адрес: `/api/v1` на `nextcupfree.com` (гость) и `admin.nextcupfree.com` (сотрудники).
- JSON, UTF-8. Время — ISO 8601 UTC. Идентификаторы — непрозрачные строки.
- Все изменения принимают заголовок `Idempotency-Key`: повтор с тем же ключом и тем же телом возвращает сохранённый ответ и не создаёт вторую операцию. Тот же ключ с другим телом — `VALIDATION_FAILED`. Сохраняются только успешные ответы, ключ действует 24 часа.
- Изменяющие запросы с cookie должны приходить с разрешённым заголовком `Origin`, иначе — `FORBIDDEN`.
- Ошибки: `{ "error": { "code": "INSUFFICIENT_BALANCE", "message": "...", "details": {...} } }`.

### Коды ошибок ядра

| Код | Когда |
|---|---|
| `UNAUTHENTICATED` / `FORBIDDEN` | нет сессии / нет прав (роль, область attrs, чужой бизнес) |
| `NOT_FOUND` | сущность не найдена или принадлежит другому бизнесу |
| `VALIDATION_FAILED` | тело не прошло проверку, в том числе по зарегистрированной JSON Schema |
| `INSUFFICIENT_BALANCE` | на счётчике меньше, чем стоит награда |
| `LIMIT_EXCEEDED` | нарушен `maxPerOperation`, `carryOver`, `cooldownMinutes` или `maxPerDay` программы; в `details` — `limit`, `allowed` (сколько ещё можно начислить) и, если поможет ожидание, `retryAfterSeconds` |
| `PUSH_REQUIRED` | для списания клиент должен быть push-ready |
| `FEATURE_NOT_IN_PLAN` | функции нет в тарифе |
| `QUOTA_EXCEEDED` | квота исчерпана |
| `PROTOCOL_UNSUPPORTED` | версия фронтенда не поддерживается |
| `RATE_LIMITED` | слишком частые запросы (HTTP 429, заголовок `Retry-After`, в `details` — `retryAfterSeconds`) |
| `NOT_IMPLEMENTED` | сервер пока не реализует эту часть протокола (HTTP 501); фронтенд считает функцию недоступной |
| `INTERNAL` | сбой на сервере (HTTP 5xx); подробности только в логах сервера, запрос можно повторить с тем же `Idempotency-Key` |

## Метаданные

`GET /meta` → 
```json
{ "protocol": "0.1.0", "supports": ">=0.1.0 <0.2.0", "vapidPublicKey": "B...", "limits": { "queryMaxRows": 10000 } }
```

`vapidPublicKey` есть, только когда на сервере настроены уведомления.

## Attrs и права

Любая сущность ядра и любая пользовательская сущность имеет поле `attrs`:

```json
"attrs": {
  "client": { "nickname": "Аня" },
  "staff":  { "note": "без сахара" },
  "owner":  { "segment": "vip" },
  "public": { "logoUrl": "...", "brandColor": "#6B3E26" }
}
```

| Область | Читают | Пишут |
|---|---|---|
| `client` | сам гость, сотрудники бизнеса | сам гость (только у своего Customer) |
| `staff` | сотрудники бизнеса | Cashier, Owner |
| `owner` | Owner | Owner |
| `public` | все, кто видит сущность, включая гостя | Owner |

Запись: `PATCH .../attrs` с JSON Merge Patch внутри одной области. Сервер не знает смысла полей. Если бизнес или фронтенд зарегистрировал схему (`entities/schema`), сервер проверяет данные по ней. Ограничение размера `attrs` — квота.

## Сущности

### Ядро

| Вид | Ключевые поля (кроме `id`, `attrs`, `createdAt`) |
|---|---|
| `business` | `name`, `plan: { features: string[], quotas: {…} }` (тариф меняет только оператор сервиса) |
| `location` | `name`, `address` |
| `register` | `locationId`, `name`, `code` (Register code, выдаёт сервер) |
| `staff` | `role: owner\|cashier`, `locationIds?`, `displayName` |
| `program` | `mechanic`, `counters`, `rewards`, `locationIds?`, `assetPack`, `active` |
| `customer` | `marker`, `pushReady`, `balances: { [programId]: { [counter]: number } }`, `lastSeenAt` |
| `segment` | `query` (язык отчётов, набор данных `customers`) |
| `broadcast` | `title`, `body`, `imageUrl?`, `url?`, `segmentId`, `scheduledAt?`, `status` |

### Пример программы

```json
{
  "mechanic": "stamps",
  "assetPack": "coffee-classic",
  "counters": {
    "stamps": { "maxPerOperation": 3, "maxPerDay": 5, "cooldownMinutes": 0, "welcome": 1, "carryOver": false }
  },
  "rewards": [
    { "id": "free-coffee", "counter": "stamps", "cost": 6, "attrs": { "public": { "title": "Бесплатный кофе" } } }
  ]
}
```

Сервер использует только `counters` (лимиты, `welcome`, `carryOver`), `rewards[].counter` и `rewards[].cost`. `mechanic`, `assetPack` и `attrs` он хранит, не разбирая.

### Пользовательские сущности

`x-<имя>` (например, `x-menu`, `x-promo`) — документы бизнеса с одними `attrs`. CRUD через общий API, права по областям attrs. Сервер не знает их смысла.

### Общий CRUD (сотрудники)

```
GET    /entities/{kind}?filter=...&cursor=...
GET    /entities/{kind}/{id}
POST   /entities/{kind}
PATCH  /entities/{kind}/{id}          # поля ядра (по правам роли)
PATCH  /entities/{kind}/{id}/attrs    # { "scope": "owner", "patch": {…} }
DELETE /entities/{kind}/{id}
```

Счётчики, операции, подтверждения и тариф через CRUD **не меняются**, только командами ядра.

## Команды ядра

`POST /commands/{name}`

| Команда | Кто | Что делает |
|---|---|---|
| `accrual.create` `{customerId, programId, counter, amount, registerId?}` | Cashier, Owner | начисление с проверкой лимитов. Создаёт Operation. Если указан `registerId`, касса получает событие `accrual.created` |
| `redemption.request` `{customerId, programId, rewardId}` | Cashier, Owner | проверяет баланс и push-ready. Создаёт Redemption `pending` и отправляет служебное уведомление |
| `redemption.resend` `{redemptionId}` | гость, Cashier | повторно отправляет уведомление |
| `redemption.cancel` `{redemptionId}` | Cashier, Owner | отменяет ожидающее списание |
| `operation.adjust` `{customerId, programId, counter, amount, reason}` | Owner | ручная корректировка. Создаёт Operation |
| `staff.invite` `{role, locationIds?}` | Owner | возвращает одноразовую ссылку-приглашение |
| `broadcast.send` `{broadcastId}` | Owner | проверяет функцию тарифа, квоты, тихие часы и согласия, ставит рассылку в очередь |

## API гостя

```
POST /guest/scan                     { registerCode } → { business(public), program(s), customer, marker }
GET  /guest/cards                    → все Customer гостя во всех бизнесах
GET  /guest/events                   SSE
POST /guest/push-subscriptions       { subscription, consent: { businessId, textVersion } }
DELETE /guest/consents/{businessId}  отписка от рассылок бизнеса
POST /guest/install-links            → { manifestUrl }    (ADR-0008)
GET  /manifest/{token}.webmanifest   манифест с start_url=/?install=<token>
POST /guest/claim-install            { token }
POST /guest/redemptions/{id}/confirm вызывается из обработчика нажатия на уведомление
GET  /guest/code                     → Guest code для сканирования кассиром
PATCH /guest/customers/{id}/attrs    только область client
POST /guest/recovery/passkey/*       по желанию
POST /guest/recovery/email           по желанию
DELETE /guest                        удаление данных (152-ФЗ)
```

## Сотрудники: вход

```
POST /auth/email-link       { email } → письмо со ссылкой
POST /auth/email-link/verify { token }
POST /auth/passkey/register/* и /auth/passkey/login/*
POST /auth/invite/accept    { token }
POST /auth/logout
```

## Касса

```
GET  /registers/{id}/events     SSE: scan.created, customer.pushReady, accrual.created,
                                      redemption.requested, redemption.confirmed, redemption.expired
GET  /registers/{id}/scans?since=…   лента за последние 30 минут
POST /registers/{id}/lookup     { guestCode } → customer   (запасной способ, камера)
```

- **Повторный скан.** Если то же устройство сканирует ту же кассу в течение 60 секунд, новый скан не создаётся: у существующего обновляется `scannedAt`, и событие `scan.created` приходит снова с тем же `id`.
- **Доставка событий** — «хотя бы один раз». После переподключения с `Last-Event-ID` сервер может повторить события, поэтому клиент отбрасывает повторы по `id` события. Каждые 15 секунд сервер шлёт строку-комментарий `: ping`.
- **Guest marker** постоянный у клиента. Сервер старается не выдавать знак, который уже есть в ленте этой кассы за последние 30 минут.

## Последовательность списания

```
Гость          Клиентское прил.     Сервер                  Админка кассы
  │ скан QR ──────►│ POST /guest/scan ──►│ scan.created ────────►│ карточка «🦊 47»
  │                │                     │                       │ «Списать»
  │                │                     │◄── redemption.request │
  │                │                     │ проверка баланса, push-ready
  │◄─── уведомление «Подтвердите» ───────│ redemption.requested ►│ «ждём гостя…»
  │ нажатие ──────►│ POST …/confirm ────►│ Operation(−6)         │
  │                │◄─ redemption.confirmed ── redemption.confirmed ►│ ✅ «выдать бесплатно»
```

Ожидающее списание живёт 5 минут, затем `redemption.expired`.

## Язык отчётов

`POST /query` (Owner; функции тарифа ограничивают доступные наборы данных и меры)

```json
{
  "dataset": "operations",
  "measures": ["count", "sum:amount"],
  "dimensions": ["programId", "attrs.owner.segment"],
  "filters": [
    { "field": "kind", "op": "eq", "value": "accrual" },
    { "field": "createdAt", "op": "gte", "value": "-30d" }
  ],
  "timeGrain": "week",
  "order": [{ "field": "createdAt", "dir": "asc" }],
  "limit": 1000
}
```

- **Наборы данных:** `customers`, `operations`, `scans`, `redemptions`, `notifications`, `entities:<kind>`.
- **Меры:** `count`, `countDistinct:<field>`, `sum|avg|min|max:<field>`.
- **Операторы:** `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `in`, `contains`, `exists`.
- **Время:** абсолютное или относительное (`-30d`, `-1y`). `timeGrain`: `hour|day|week|month`.
- Сервер всегда подставляет фильтр по текущему бизнесу. Есть ограничения по строкам и времени выполнения.
- `POST /export` — тот же запрос, без `measures`. Возвращает строки в CSV или JSON (функция тарифа `export`).

Описание отчёта во фронтенде (`packages/reports/<id>.json`):

```json
{ "id": "weekly-accruals", "title": { "ru": "Начисления по неделям", "en": "Weekly accruals" },
  "query": { "...": "как выше" }, "view": { "type": "line", "x": "createdAt", "y": "count" },
  "requiresFeature": "reports.builder" }
```

## Квоты (проверяет сервер)

| Квота | Бесплатно |
|---|---|
| `locations.max` | 1 |
| `registers.max` | 2 |
| `programs.max` | 1 |
| `broadcasts.perCustomerPerYear` | 1 |
| `broadcasts.perCustomerPerWeek` (жёсткий предел для всех тарифов) | 2 |
| `attrs.maxBytes` | 4096 |

## Лимиты программы

- `maxPerOperation` — сколько единиц можно начислить за одну операцию.
- `maxPerDay` — сколько можно начислить клиенту за любые **скользящие 24 часа** (часового пояса у бизнеса пока нет).
- `cooldownMinutes` — сколько минут должно пройти между двумя начислениями; `0` — без ограничения. Правило «не чаще одной отметки в N часов» — это `cooldownMinutes: N·60`, например `240` для четырёх часов.
- `welcome` — сколько приветственных отметок (Welcome Stamp) сервер начисляет новому клиенту при первом скане ([ADR-0009](adr/0009-welcome-stamps.md)); `0` или нет поля — не начисляет. Отметки получает только клиент, созданный этим сканом, по каждой активной программе, действующей в точке кассы. Должно быть меньше самой дешёвой награды этого счётчика. В журнале это Operation вида `welcome` без сотрудника.
- `carryOver` — можно ли копить сверх стоимости награды (по умолчанию `false`). Если `false` и у счётчика есть награды, баланс не может превысить самую дорогую из них: начисление сверх этого отклоняется с `LIMIT_EXCEEDED`, `limit: "carryOver"`, а `allowed` говорит, сколько ещё можно начислить. Начисление не урезается.

Лимиты проверяются по порядку `maxPerOperation` → `carryOver` → `cooldownMinutes` → `maxPerDay`, в ответе — первое нарушение. `maxPerOperation`, `maxPerDay` и `cooldownMinutes` считают только начисления сотрудников (`accrual`), приветственные отметки в них не входят.

**Новая карта после награды** начинается всегда: списание вычитает стоимость награды, и карта продолжается с остатка (без переноса — с нуля). Отдельной настройки нет.

Виды Operation: `accrual` (начисление сотрудника), `welcome` (приветственные отметки), `redemption` (списание), `adjustment` (ручная корректировка).

## Тестовое расширение

Пути `/_test/*` есть **только в тестовых сборках** сервера и mock-сервера и никогда не доступны в продакшене. Ими пользуются тесты на соответствие протоколу:

| Путь | Что делает |
|---|---|
| `POST /_test/reset` | удаляет все данные и сбрасывает сдвиг времени |
| `POST /_test/businesses` | создаёт бизнес с точками, кассами и программой |
| `POST /_test/staff-sessions` | создаёт сотрудника и выдаёт ему сессию (cookie) |
| `POST /_test/clock` | сдвигает время сервера, чтобы проверять лимиты |

## См. также

- [Архитектура](architecture.md) — где протокол живёт в monorepo
- [Глоссарий](../GLOSSARY.md) — термины сущностей протокола
- [ADR-0001](adr/0001-public-frontend-private-server.md) — протокол как единственная связь с сервером

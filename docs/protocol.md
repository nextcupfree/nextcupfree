[← Архитектура](architecture.md) · [К README](../README.ru.md) · [Безопасность →](security.md)

# Протокол v0.1 — черновик

> **Статус: черновик.** Транспорт и детали зависят от «особого» сервера, который ещё не описан. Формальная спецификация появится в `packages/protocol` (OpenAPI + JSON Schema). Этот документ задаёт смысл протокола.

## Общее

- Базовый адрес: `/api/v1` на `nextcupfree.com` (гость) и `admin.nextcupfree.com` (сотрудники).
- JSON, UTF-8. Время — ISO 8601 UTC. Идентификаторы — непрозрачные строки.
- Все изменения принимают заголовок `Idempotency-Key`: повтор с тем же ключом не создаёт вторую операцию.
- Ошибки: `{ "error": { "code": "INSUFFICIENT_BALANCE", "message": "...", "details": {...} } }`.

### Коды ошибок ядра

| Код | Когда |
|---|---|
| `UNAUTHENTICATED` / `FORBIDDEN` | нет сессии / нет прав (роль, область attrs, чужой бизнес) |
| `NOT_FOUND` | сущность не найдена или принадлежит другому бизнесу |
| `VALIDATION_FAILED` | тело не прошло проверку, в том числе по зарегистрированной JSON Schema |
| `INSUFFICIENT_BALANCE` | на счётчике меньше, чем стоит награда |
| `LIMIT_EXCEEDED` | нарушен `maxPerOperation`, `maxPerDay` или `cooldownMinutes` программы |
| `PUSH_REQUIRED` | для списания клиент должен быть push-ready |
| `FEATURE_NOT_IN_PLAN` | функции нет в тарифе |
| `QUOTA_EXCEEDED` | квота исчерпана |
| `PROTOCOL_UNSUPPORTED` | версия фронтенда не поддерживается |

## Метаданные

`GET /meta` → 
```json
{ "protocol": "0.1.0", "supports": ">=0.1.0 <0.2.0", "vapidPublicKey": "B...", "limits": { "queryMaxRows": 10000 } }
```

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
    "stamps": { "maxPerOperation": 3, "maxPerDay": 5, "cooldownMinutes": 0 }
  },
  "rewards": [
    { "id": "free-coffee", "counter": "stamps", "cost": 6, "attrs": { "public": { "title": "Бесплатный кофе" } } }
  ]
}
```

Сервер использует только `counters`, `rewards[].counter` и `rewards[].cost`, а также лимиты. `mechanic`, `assetPack` и `attrs` он хранит, не разбирая.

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
| `accrual.create` `{customerId, programId, counter, amount}` | Cashier, Owner | начисление с проверкой лимитов. Создаёт Operation |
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
GET  /registers/{id}/scans?since=…   лента за последние N минут
POST /registers/{id}/lookup     { guestCode } → customer   (запасной способ, камера)
```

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

## См. также

- [Архитектура](architecture.md) — где протокол живёт в monorepo
- [Глоссарий](../GLOSSARY.md) — термины сущностей протокола
- [ADR-0001](adr/0001-public-frontend-private-server.md) — протокол как единственная связь с сервером

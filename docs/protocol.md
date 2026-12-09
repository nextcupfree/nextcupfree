[← Архитектура](architecture.md) · [К README](../README.ru.md) · [Безопасность →](security.md)

# Протокол v0.1 — черновик

> **Статус: v0.1, бета (`0.1.0-beta.1`).** Транспорт: REST + SSE. Весь протокол формально описан в [`packages/protocol/openapi/openapi.yaml`](../packages/protocol/openapi/openapi.yaml), документы вне HTTP — в [`packages/protocol/schemas`](../packages/protocol/schemas). Сервер реализует часть протокола, остальные операции отвечают `NOT_IMPLEMENTED`. Этот документ задаёт смысл протокола.

## Общее

- Базовый адрес: `/api/v1` на `nextcupfree.com` (гость) и `admin.nextcupfree.com` (сотрудники).
- JSON, UTF-8. Время — ISO 8601 UTC. Идентификаторы — непрозрачные строки.
- Все изменения принимают заголовок `Idempotency-Key`: повтор с тем же ключом и тем же телом возвращает сохранённый ответ и не создаёт вторую операцию. Тот же ключ с другим телом — `VALIDATION_FAILED`. Сохраняются только успешные ответы, ключ действует 24 часа. Уточнения для отдельных операций описаны у них (Install link, удаление данных).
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
{ "protocol": "0.1.0-beta.1", "supports": ">=0.1.0-beta.1 <0.2.0", "vapidPublicKey": "B...", "limits": { "queryMaxRows": 10000 } }
```

`vapidPublicKey` есть, только когда на сервере настроены уведомления.

**Версии.** Пока сервер реализует не весь контракт, версия — `0.1.0-beta.N`; нереализованные операции отвечают HTTP 501 `NOT_IMPLEMENTED`, и фронтенд показывает функцию недоступной. Версия `0.1.0` выходит, когда сервер реализует весь контракт (до пилота).

## Attrs и права

Любая сущность ядра и любая пользовательская сущность имеет поле `attrs`:

```json
"attrs": {
  "client": { "nickname": "Аня" },
  "staff":  { "note": "без сахара" },
  "owner":  { "segment": "vip" },
  "public": { "brandColor": "#6B3E26", "promoText": "Капучино −20% до пятницы" }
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
| `business` | `name`, `plan: { features: string[], quotas: {…} }` (тариф меняет только оператор сервиса), `logoImageId?` (логотип, см. «Картинки и брендинг») |
| `location` | `name`, `address`, `timezone?` (часовой пояс IANA, например `Europe/Moscow`, для тихих часов; сервер проверяет имя) |
| `register` | `locationId`, `name`, `code` (Register code, выдаёт сервер) |
| `staff` | `role: owner\|cashier`, `locationIds?`, `displayName` |
| `program` | `mechanic`, `counters`, `rewards`, `reminders?`, `locationIds?`, `assetPack`, `active` |
| `customer` | `marker`, `pushReady`, `balances: { [programId]: { [counter]: number } }`, `lastSeenAt` |
| `segment` | `query` (язык отчётов, набор данных `customers`) |
| `broadcast` | `title`, `body`, `imageUrl?`, `url?`, `segmentId`, `scheduledAt?`, `status` |
| `image` | `contentType`, `bytes`, `width`, `height`, `url` (загружается через `POST /images`, см. «Картинки и брендинг») |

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
  ],
  "reminders": { "almostThere": { "afterDays": 7 }, "winBack": { "afterDays": 30 } }
}
```

Сервер использует только `counters` (лимиты, `welcome`, `carryOver`), `rewards[].counter`, `rewards[].cost`, `reminders` и название награды `rewards[].attrs.public.title` в тексте напоминаний. `mechanic`, `assetPack` и `attrs` он хранит, не разбирая.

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

- `filter` — JSON-массив условий языка отчётов, например `[{"field":"locationId","op":"eq","value":"loc_…"}]`; `cursor` — `nextCursor` предыдущей страницы, `limit` — до 200.
- Создаются через CRUD только `location`, `register`, `program`, `segment`, `broadcast` (черновиком) и `x-*`. Бизнес и владелец появляются при регистрации, сотрудники — по приглашению, клиенты — при скане, операции и списания — командами. `operation`, `redemption` и `image` только читаются (картинки загружаются через `POST /images`). `segment`, `broadcast` и `image` видит только Owner.
- Удаление точки или кассы с историей переводит её в архив, программы — выключает (балансы и журнал остаются). Удаление картинки, которая была логотипом, убирает логотип. Клиента удаляет только сам гость (`DELETE /guest`).

Счётчики, операции, подтверждения и тариф через CRUD **не меняются**, только командами ядра.

### Схемы attrs

```
GET    /entity-schemas/{kind}
PUT    /entity-schemas/{kind}         { "scopes": { "owner": {JSON Schema}, "public": {…} } }   (Owner)
DELETE /entity-schemas/{kind}
```

После регистрации схемы сервер проверяет по ней каждую запись attrs в этих областях (`VALIDATION_FAILED`, в `details.field` — поле). Уже сохранённые данные не перепроверяются.

## Команды ядра

`POST /commands/{name}`

| Команда | Кто | Что делает |
|---|---|---|
| `accrual.create` `{customerId, programId, counter, amount, registerId?}` | Cashier, Owner | начисление с проверкой лимитов. Создаёт Operation. Если указан `registerId`, касса получает событие `accrual.created` |
| `redemption.request` `{customerId, programId, rewardId, registerId?}` | Cashier, Owner | проверяет баланс и push-ready. Создаёт Redemption `pending` и отправляет служебное уведомление с одноразовым `confirmToken`. У клиента в программе может быть только одно ожидающее списание: новый запрос отменяет прежнее |
| `redemption.resend` `{redemptionId}` | гость, Cashier | повторно отправляет уведомление с новым `confirmToken` (старый перестаёт действовать), срок не продлевает |
| `redemption.cancel` `{redemptionId}` | Cashier, Owner | отменяет ожидающее списание: статус `cancelled`, касса и гость получают `redemption.expired` |
| `operation.adjust` `{customerId, programId, counter, amount, reason}` | Owner | ручная корректировка. Создаёт Operation `adjustment`. Лимиты и `carryOver` не действуют, баланс не может стать отрицательным (`INSUFFICIENT_BALANCE`) |
| `staff.invite` `{role, locationIds?}` | Owner | возвращает одноразовую ссылку-приглашение на 7 дней |
| `broadcast.send` `{broadcastId}` | Owner | проверяет функцию тарифа, квоты, тихие часы и согласия, ставит рассылку в очередь (см. «Рассылки») |

## Рассылки

**Сегмент** — сохранённое правило отбора клиентов: `query` с `dataset: "customers"` и фильтрами `filters` по полям списка клиентов (`id`, `marker`, `pushReady`, `marketingConsent`, `lastSeenAt`, `createdAt`, `attrs.<область>.<путь>`). Другой набор данных или поле — `VALIDATION_FAILED`. Относительное время (`-30d`) считается от момента отправки рассылки. Остальные части запроса сегмент не использует. Сегмент без фильтров — все клиенты бизнеса. Сегмент, на который ссылается хоть одна рассылка, удалить нельзя (`VALIDATION_FAILED`).

**Рассылка** создаётся черновиком (`draft`). Черновик можно менять и удалять, `scheduledAt: null` снимает отложенную отправку. `PATCH {"status":"cancelled"}` без других полей отменяет черновик или рассылку в очереди.

`broadcast.send` проверяет по порядку:

1. рассылка есть в этом бизнесе (`NOT_FOUND`) и это черновик (`VALIDATION_FAILED`, `details.field: "status"`);
2. функции тарифа: `broadcasts.segments`, если у сегмента есть фильтры, и `broadcasts.scheduled`, если задан `scheduledAt` (`FEATURE_NOT_IN_PLAN`, `details.feature`);
3. `scheduledAt` не в прошлом (`VALIDATION_FAILED`, `details.field: "scheduledAt"`);
4. получатели: клиенты сегмента, готовые к уведомлениям (Marketing consent этого бизнеса и подписка на уведомления). Клиенты сверх квоты `broadcasts.perCustomerPerYear` или жёсткого предела `broadcasts.perCustomerPerWeek` (в него входят и напоминания) пропускаются. Если готовых клиентов нет — `VALIDATION_FAILED` (`details.field: "segmentId"`), если все готовые сверх квоты — `QUOTA_EXCEEDED`.

Успешная отправка переводит рассылку в `queued` и записывает `recipients` — число отобранных клиентов. Дальше статус меняется сам: `sending` — пошла первая доставка, `sent` — получателей в очереди не осталось. `delivered` — сколько уведомлений передано в службу push.

**Время доставки.** Каждому получателю рассылка приходит в `scheduledAt` (или сразу). Если это время попадает в тихие часы (22:00–9:00 по местному времени), доставка переносится на 9:00. Местное время — часовой пояс точки, где клиент сканировал последним; если его нет — `Europe/Moscow`. Перед доставкой сервер проверяет получателя ещё раз: рассылка не отменена, клиент не удалён, согласие и подписка на месте. Иначе получатель пропускается: без согласия реклама не отправляется.

## Напоминания

**Reminder** (напоминание) — уведомление, которое сервер отправляет клиенту сам, по правилу программы. Владелец включает правила в `reminders` программы, по умолчанию все выключены. Бесплатно на любом тарифе. Гостям и кассирам `reminders` не показывается.

| Правило | Вид уведомления | Повод | `afterDays` |
|---|---|---|---|
| `almostThere` | `reminder.almostThere` | до следующей награды осталась одна отметка | 1–90 |
| `rewardWaiting` | `reminder.rewardWaiting` | отметок хватает на награду | 1–90 |
| `winBack` | `reminder.winBack` | клиент давно не сканировал | 7–365 |

Нет ключа — правило выключено; `{}` или нет `reminders` — выключены все. `afterDays` вне диапазона — `VALIDATION_FAILED`, `details.field: "reminders.<правило>.afterDays"`. `PATCH` с `reminders` заменяет блок целиком.

**Повод.** Сервер смотрит живых клиентов активных программ:

- по каждому счётчику с наградами и балансом `b > 0`: если `b` не меньше стоимости самой дешёвой награды — повод `rewardWaiting`, иначе если следующая награда стоит ровно `b + 1` — повод `almostThere` (если подходят оба, например награды за 6 и 10 при `b = 9`, — `rewardWaiting`). Время повода — последнее изменение этого баланса;
- `winBack`: время повода — последний скан клиента (`lastSeenAt`). Если `winBack` включён в нескольких активных программах, действует наименьший `afterDays`; на один повод клиент получает один `winBack`, а не по одному на программу.

Повод наступает через `afterDays` дней после своего времени и остаётся свежим ещё 30 дней. По устаревшему поводу напоминание не отправляется: если владелец включит напоминания, гости, ушедшие год назад, их не получат.

**Одно напоминание на повод.** Новое начисление, списание, корректировка, приветственные отметки или объединение карт при восстановлении меняют баланс и начинают новый повод; новый скан начинает новый повод `winBack`.

**Это реклама.** Напоминания идут только клиентам, готовым к уведомлениям (Marketing consent этого бизнеса и подписка). Это не служебные уведомления. Когда повод наступил, сервер ставит напоминание в очередь, только если клиент:

1. не получал другого напоминания этого бизнеса за последние 24 часа;
2. не достиг предела `broadcasts.perCustomerPerWeek`: в него входят и получатели рассылок, и напоминания за скользящие 7 дней.

Иначе напоминание ждёт и пробует снова, пока повод свежий. Годовую квоту рассылок `broadcasts.perCustomerPerYear` напоминания не тратят.

**Доставка** — как у рассылок: время в тихие часы (22:00–9:00 по часовому поясу точки последнего скана, без него — `Europe/Moscow`) переносится на 9:00. Перед доставкой сервер проверяет ещё раз: клиент жив и готов к уведомлениям, программа активна и правило включено, повод тот же. Иначе напоминание пропускается.

**Текст** пишет сервер на языке владельца бизнеса, с названием бизнеса и награды. В уведомлении `kind` — вид напоминания и `businessId`, ссылки нет: нажатие открывает карту гостя в этом бизнесе.

### Функции тарифа

| Функция | Что открывает |
|---|---|
| `broadcasts.segments` | рассылка по сегменту с фильтрами (без функции — только «все клиенты») |
| `broadcasts.scheduled` | отложенная рассылка (`scheduledAt`) |
| `reports.builder` | экран конструктора отчётов в админке; сам `POST /query` доступен на любом тарифе |
| `export` | `POST /export` |
| `branding` | загрузка картинок и логотип; гость видит логотип, фирменный цвет и свои картинки отметок, подписи сервиса нет (см. «Картинки и брендинг») |

## API гостя

```
POST /guest/scan                     { registerCode } → { business(public), program(s), customer, marker }
GET  /guest/cards                    → все Customer гостя во всех бизнесах
GET  /guest/events                   SSE
POST /guest/push-subscriptions       { subscription, consent?: { businessId, textVersion } }
DELETE /guest/consents/{businessId}  отписка от рассылок бизнеса
POST /guest/install-links            { businessId? } → { manifestUrl, expiresAt }    (ADR-0008)
GET  /manifest/{token}               манифест (application/manifest+json) с start_url=/?install=<token>
POST /guest/claim-install            { token }
POST /guest/redemptions/{id}/confirm { token } — вызывается из обработчика нажатия на уведомление
GET  /guest/code                     → { code, expiresAt } — Guest code для сканирования кассиром
PATCH /guest/customers/{id}/attrs    { patch } — только область client
GET  /guest/recovery                 → { email? (маскированный), passkeys }
POST /guest/recovery/passkey/register/options | /verify   по желанию
POST /guest/recovery/passkey/login/options | /verify      восстановление на новом устройстве
POST /guest/recovery/email           { email } — по желанию
POST /guest/recovery/email/verify    { token }
DELETE /guest                        удаление данных (152-ФЗ)
```

- **Манифест.** Путь без расширения `.webmanifest`: тип задаёт заголовок `Content-Type`, а браузеру достаточно `<link rel="manifest">`.
- **Манифест с брендом.** `businessId` — карта, с которой гость устанавливает приложение. Если у устройства есть живой клиент в этом бизнесе и у бизнеса есть функция `branding`, в манифесте название бизнеса (`name`, первые 12 символов — `short_name`) и логотип вместо иконок сервиса. Логотип ставится, только если он квадратный и не меньше 192 точек, иначе иконки остаются сервисными. Во всех остальных случаях, в том числе для чужого или неизвестного бизнеса, манифест сервисный, без ошибки. Выбор делается при создании ссылки, повтор с тем же `Idempotency-Key` его сохраняет.
- **Повтор запроса Install link** с тем же `Idempotency-Key` возвращает ту же ссылку с тем же `expiresAt`, но токен может быть новым: сервер хранит токены только в виде хеша. Прежний токен после этого не действует, рабочая ссылка всегда одна. Если ссылка уже использована или истекла, повтор выдаёт новую ссылку.
- **Подтверждение списания** требует `confirmToken` из уведомления (ADR-0002): одной cookie устройства недостаточно, иначе гость мог бы подтвердить списание без уведомления.
- **Guest code** живёт 5 минут и обновляется на экране. Если у гостя ещё нет клиента в этом бизнесе, `lookup` на кассе создаёт его так же, как первый скан.
- **Восстановление.** Passkey и email гость привязывает по желанию. На новом устройстве после входа по passkey или по ссылке из письма устройство становится устройством того же гостя. Если у нового устройства уже были свои клиенты, они объединяются с восстановленными по бизнесам: балансы и журнал сохраняются.
- **Удаление данных** удаляет гостя, устройства, подписки, согласия, способы восстановления и клиентов во всех бизнесах. Операции и сканирования остаются у бизнесов без связи с человеком (их считают отчёты). Повтор с тем же `Idempotency-Key` и той же cookie устройства возвращает `204` и снова стирает cookie, хотя устройства уже нет; с другим ключом — `UNAUTHENTICATED`.

### Ссылки на клиентское приложение

Сервер формирует ссылки на клиентское приложение (`https://nextcupfree.com`) только по этим путям — они часть контракта:

| Путь | Где используется |
|---|---|
| `/q/<registerCode>` | QR-код кассы |
| `/redemptions/<redemptionId>` | `NotificationPayload.url` уведомления `redemption.confirm`; обработчик нажатия добавляет `?confirmToken=<token>` из того же уведомления |
| `/?install=<token>` | `start_url` манифеста Install link (`GET /manifest/{token}`); `id` манифеста постоянный — `"/"`, иначе каждая установка станет отдельным приложением |
| `/recover?token=<token>` | ссылка в письме восстановления; приложение передаёт токен в `POST /guest/recovery/email/verify` |

### Ссылки на админку

Сервер формирует ссылки на админку (`https://admin.nextcupfree.com`) только по этим путям — они тоже часть контракта:

| Путь | Где используется |
|---|---|
| `/sign-in?token=<token>` | письма входа, регистрации бизнеса и приглашения (после `POST /auth/invite/accept`); админка передаёт токен в `POST /auth/email-link/verify` |
| `/invite/<token>` | `inviteUrl` из ответа `staff.invite`; админка передаёт токен в `POST /auth/invite/accept` |

### События гостя

`GET /guest/events` — тот же формат, что у кассы. Приходят только события клиентов этого гостя: `accrual.created`, `customer.pushReady`, `redemption.requested`, `redemption.confirmed`, `redemption.expired`.

## Сотрудники: вход

```
POST /auth/sign-up          { email, businessName, locale? } → письмо со ссылкой (регистрация бизнеса)
POST /auth/email-link       { email } → письмо со ссылкой
POST /auth/email-link/verify { token } → { staff, business }, cookie сессии
POST /auth/passkey/register/options | /verify    (в сессии)
POST /auth/passkey/login/options | /verify
POST /auth/invite/accept    { token, email, displayName } → письмо со ссылкой
POST /auth/logout
GET  /auth/session          → { staff, business }
```

- Ответ на запросы с email всегда `202`, чтобы нельзя было узнать, зарегистрирован ли адрес. Ссылка действует 15 минут и один раз.
- `verify` принимает токены всех писем: входа, регистрации (создаёт бизнес с бесплатным тарифом и владельца) и приглашения (создаёт сотрудника с личным аккаунтом).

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

Ожидающее списание живёт 5 минут, затем `redemption.expired`. В уведомлении (`NotificationPayload`) есть `redemptionId` и одноразовый `confirmToken`; обработчик нажатия отправляет его в `POST /guest/redemptions/{id}/confirm`.

## Язык отчётов

`POST /query` — только Owner, на любом тарифе. Сервер всегда подставляет фильтр по текущему бизнесу, ограничивает число строк (`limits.queryMaxRows` из `/meta`) и время выполнения.

```json
{
  "dataset": "operations",
  "measures": ["count", "sum:amount"],
  "dimensions": ["programId", "createdAt"],
  "filters": [
    { "field": "kind", "op": "eq", "value": "accrual" },
    { "field": "createdAt", "op": "gte", "value": "-30d" }
  ],
  "timeGrain": "week",
  "timeZone": "Europe/Moscow",
  "order": [{ "field": "createdAt", "dir": "asc" }],
  "limit": 1000
}
```

**Наборы данных и поля.** Фильтры, разрезы (`dimensions`) и меры принимают только эти поля, любое другое — `VALIDATION_FAILED`. В скобках — тип поля.

| Набор | Строки | Поля |
|---|---|---|
| `customers` | живые клиенты бизнеса (удалённые гости не входят) | `id` (id), `marker` (текст), `pushReady`, `marketingConsent` (да/нет), `lastSeenAt`, `createdAt` (время), `attrs.<область>.<путь>` |
| `operations` | все операции | `id`, `kind` (текст), `customerId`, `programId` (id), `counter` (текст), `amount` (число), `staffId`, `registerId`, `locationId` (id), `createdAt` (время) |
| `scans` | все сканы | `id`, `customerId`, `registerId`, `locationId` (id), `createdAt` (время скана) |
| `redemptions` | все списания | `id`, `customerId`, `programId` (id), `rewardId`, `counter`, `status` (текст), `cost` (число), `staffId`, `registerId`, `locationId` (id), `requestedAt`, `expiresAt`, `confirmedAt`, `createdAt` (= `requestedAt`) (время) |
| `notifications` | служебные уведомления, уведомления рассылок и напоминания клиентам бизнеса | `id`, `kind` (текст: `redemption.confirm`, `broadcast`, `reminder.almostThere`, `reminder.rewardWaiting`, `reminder.winBack`), `customerId`, `broadcastId` (id), `createdAt` (время) |
| `entities:x-<вид>` | пользовательские сущности этого вида | `id`, `createdAt`, `updatedAt` (время), `attrs.<область>.<путь>` |

`customerId` — действующий клиент (после объединения карт при восстановлении), как в журнале операций. Строки удалённых гостей остаются во всех наборах, кроме `customers`, обезличенными. Owner читает все области attrs.

`locationId` — точка кассы строки на момент запроса: если кассу перенести в другую точку, её история переходит вместе с ней. У строки без кассы (например, `adjustment`) — `null`. Это поле есть только в отчётах, в списках сущностей его нет.

- **Операторы фильтров:** `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `in`, `contains`, `exists`. Время — абсолютное (RFC 3339) или относительное от момента запроса: `-12h`, `-30d`, `-2w` (неделя — 7 дней), `-1m` (30 дней), `-1y` (365 дней).
- **Меры:** `count`; `countDistinct:<поле>` — для любого поля, кроме attrs; `sum:` и `avg:` — только для чисел; `min:` и `max:` — для чисел и времени. Без `measures` (или с пустым списком) мера одна — `count`. Повтор меры — ошибка.
- **Разрезы:** не больше трёх, без повторов. Поле времени в разрезе требует `timeGrain` (`hour`, `day`, `week`, `month`), а `timeGrain` без поля времени в разрезе — ошибка. Значение такого разреза — начало интервала. Интервалы считаются в часовом поясе `timeZone` (имя IANA, по умолчанию `UTC`), неделя начинается с понедельника. На относительное время в фильтрах `timeZone` не влияет.
- **Результат:** `columns` — сначала разрезы, потом меры, в порядке запроса и с именами из запроса. Типы колонок: id и текст — `string`, число — `number`, да/нет — `boolean`, время — `time`, attrs — `json`; `count`, `countDistinct`, `sum`, `avg` — `number`, `min` и `max` — тип поля. Без разрезов строка ровно одна: на пустых данных `count` равен 0, остальные меры — `null`. Время в строках — момент в формате RFC 3339, сравнивать его нужно как момент, а не как строку. Id — с префиксом (`cus_…`).
- **Порядок и предел:** сначала `order` (только по колонкам результата), затем по всем разрезам по возрастанию. `null` всегда в конце, текст сравнивается по кодам символов. `limit` по умолчанию и максимум — `limits.queryMaxRows`; `truncated: true` значит, что строк было больше.
- **Ошибки:** `VALIDATION_FAILED`, в `details.field` — часть запроса: `dataset`, `measures.<i>`, `dimensions` (больше трёх), `dimensions.<i>`, `filters.<i>`, `order.<i>`, `timeGrain`, `timeZone`. Если запрос не уложился в предел времени — `details.field: "query"`: нужно сузить фильтры.

### Выгрузка

`POST /export` — строки набора данных в CSV или JSON, по одной на строку набора, без группировки. Только Owner (кассиру — `FORBIDDEN`), затем функция тарифа `export` (`FEATURE_NOT_IN_PLAN`, `details.feature: "export"`), затем проверка запроса.

```json
{
  "dataset": "scans",
  "fields": ["createdAt", "locationId", "registerId", "customerId"],
  "filters": [{ "field": "createdAt", "op": "gte", "value": "-30d" }],
  "order": [{ "field": "createdAt", "dir": "desc" }],
  "format": "csv",
  "delimiter": ";",
  "timeZone": "Europe/Moscow"
}
```

- **Поля** `fields` — колонки в этом порядке, с именами как в запросе. Допустимы поля набора из таблицы выше, включая `attrs.<область>.<путь>`. Без `fields` выгружаются все поля набора, кроме attrs, в порядке таблицы; attrs — только если перечислены. Пустой список — ошибка `fields`, неизвестное или повторное поле — `fields.<i>`.
- **Фильтры** — как в `/query`.
- **Порядок:** сначала `order` (только по выгружаемым колонкам), затем по `createdAt` и по `id` по возрастанию, поэтому порядок строк всегда один и тот же.
- **Предел:** `limit` по умолчанию и максимум — `limits.queryMaxRows`. В JSON обрезку показывает `truncated`; в CSV такого признака нет: если важно общее число строк, сначала посчитайте его через `/query`.
- **JSON** (`format: "json"`) — `QueryResult`, как у `/query`. Время — момент RFC 3339 в UTC, `timeZone` на него не влияет.
- **CSV** (`format: "csv"`): `text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="<набор>.csv"` (для `entities:x-<вид>` — `x-<вид>.csv`), `Cache-Control: no-store`.
  - Файл начинается с UTF-8 BOM, первая запись — заголовок (имена колонок), записи заканчиваются CRLF.
  - Разделитель `delimiter` — `,` (по умолчанию) или `;` (удобнее для Excel с русскими настройками).
  - Ячейка берётся в кавычки `"`, если в ней есть разделитель, `"`, CR, LF, пробел в начале или в конце; `"` внутри удваивается.
  - Значения: текст и id — как есть (id с префиксом); число — десятичная запись с точкой, без экспоненты; да/нет — `true`/`false`; `null` — пустая ячейка; время — `ГГГГ-ММ-ДД ЧЧ:ММ:СС` в часовом поясе `timeZone` (имя IANA, по умолчанию `UTC`), без смещения; строка из attrs — как текст, другие значения attrs — компактный JSON.
  - Защита от формул в таблицах: перед текстом (в том числе из attrs), который начинается с `=`, `+`, `-`, `@`, TAB или CR, ставится `'`. Числа не меняются, поэтому корректировка `-2` остаётся `-2`.
- **Ошибки:** `VALIDATION_FAILED`, в `details.field` — первая неверная часть по порядку: `dataset`, `fields` или `fields.<i>`, `filters.<i>`, `order.<i>`, `limit`, `format`, `delimiter`, `timeZone`. Если выгрузка не уложилась в предел времени — `query`. Выгрузка делит с `/query` предел времени и очередь запросов.

Описание отчёта во фронтенде (`packages/reports/<id>.json`, схема `packages/protocol/schemas/report-definition.schema.json`):

```json
{ "id": "weekly-accruals", "title": { "ru": "Начисления по неделям", "en": "Weekly accruals" },
  "query": { "...": "как выше" }, "view": { "type": "line", "x": "createdAt", "y": "count" },
  "requiresFeature": "reports.builder" }
```

Вид `view.type`: `number`, `line`, `bar`, `table` или `ratio` — доля: первая мера `query`, делённая на первую меру запроса `denominator`. `view.fold: "weekday"` сворачивает дни в дни недели. Часовой пояс админка подставляет сама, в описании его нет.

### Атрибуты карты гостя

Соглашения фронтенда для `attrs.public` бизнеса. Сервер их не разбирает, их пишет Owner в админке, а клиентское приложение показывает гостю.

| Ключ | Что значит |
|---|---|
| `brandColor` | фирменный цвет (`#RRGGBB`); показывается, только если `branding` (см. «Картинки и брендинг») |
| `promoText` | Promo banner: текст до 140 символов |
| `promoUrl` | ссылка промо-баннера (`https:`), необязательно |
| `promoUntil` | последний день показа баннера (`ГГГГ-ММ-ДД`, по местной дате гостя), необязательно |
| `reviewUrl` | Review link: страница бизнеса в Яндекс Картах, Google Картах или 2ГИС (`https:`) |

### Сохранённые отчёты

Соглашение фронтенда, сервер его не разбирает. Saved report — пользовательская сущность `x-report`. Owner создаёт её в конструкторе отчётов админки; описание лежит в `attrs.owner`, поэтому его видит только владелец. Кассир может увидеть, что такие записи есть (id и время), но не их содержимое.

| Ключ `attrs.owner` | Что значит |
|---|---|
| `title` | название отчёта, 1–80 символов |
| `report` | `{ "v": 1, "query": {…}, "view": {…} }` — запрос и вид, как в описании отчёта выше; `v` — версия формата |

Размер ограничен квотой `attrs.maxBytes`. Админка меняет отчёт одним `PATCH .../attrs` с JSON Merge Patch, где удалённые ключи равны `null`.

## Картинки и брендинг

### Картинки

```
POST /images             тело — сама картинка, Content-Type: image/png | image/jpeg | image/webp   (Owner)
GET  /images/{imageId}   байты картинки, без входа
```

`POST /images` → сущность `image`:

```json
{ "id": "img_01J…", "contentType": "image/png", "bytes": 18234, "width": 512, "height": 512,
  "url": "/api/v1/images/img_01J…", "createdAt": "2026-12-09T10:00:00Z" }
```

- **Проверки по порядку.** Сначала роль: только Owner, кассиру — `FORBIDDEN`. Затем функция тарифа `branding` (`FEATURE_NOT_IN_PLAN`, `details.feature: "branding"`). Затем квота `images.max` — сколько картинок бизнес хранит (`QUOTA_EXCEEDED`). Последним проверяется содержимое.
- **Содержимое.** Сервер смотрит на сами байты и не пережимает их. Ошибка — `VALIDATION_FAILED`, `details.field: "image"`, `details.reason`:
  - `empty` — пустое тело;
  - `tooLarge` — больше 262 144 байт (256 КБ), сервер дальше не читает;
  - `type` — не PNG, не JPEG и не WebP или не тот формат, что в `Content-Type`;
  - `dimensions` — ширина или высота 0 или больше 1024 точек.
- **SVG не принимается.** В нём может быть скрипт, а картинки отдаются с того же адреса, что и приложения.
- **Отдача.** `GET /images/{imageId}` отдаёт сохранённые байты с сохранённым `Content-Type` и заголовками:
  - `Cache-Control: public, max-age=31536000, immutable` — содержимое id никогда не меняется;
  - `X-Content-Type-Options: nosniff`;
  - `Content-Security-Policy: default-src 'none'; sandbox`;
  - `Cross-Origin-Resource-Policy: same-origin`.
  Неизвестная или удалённая картинка — `NOT_FOUND`. Картинки отдаются при любом тарифе: показывать ли их гостю, решает приложение по `branding`.
- **Список и удаление** — через общий CRUD: `GET /entities/image`, `DELETE /entities/image/{id}` (только Owner). Создать или изменить картинку через CRUD нельзя (`FORBIDDEN`, как у других видов, которые CRUD не создаёт).

### Брендинг

- **Логотип** — поле ядра `business.logoImageId`. Owner ставит его через `PATCH /entities/business/{id}`. Сначала проверяется функция `branding` (`FEATURE_NOT_IN_PLAN`), затем что это картинка своего бизнеса (иначе `VALIDATION_FAILED`, `details.field: "logoImageId"`). Убрать логотип (`null`) можно на любом тарифе.
- **Бизнес глазами гостя** (`PublicBusiness`: скан, карты гостя) содержит `branding` — есть ли функция в тарифе — и `logoImageId`, только если `branding` и логотип задан.
- **Фирменный цвет** — `attrs.public.brandColor` бизнеса (см. «Атрибуты карты гостя»).
- **Свои картинки отметок** — соглашение фронтенда в `attrs.public` программы, сервер его не разбирает:

| Ключ `attrs.public.assetImages` | Что значит |
|---|---|
| `stampEmpty` | id картинки пустой отметки |
| `stampFilled` | id картинки заполненной отметки |
| `reward` | id картинки награды |

Каждый ключ необязателен. Вместо отсутствующей или не загрузившейся картинки показывается картинка из набора `assetPack` программы; `assetPack` всегда остаётся id встроенного набора.

- **Без `branding`** клиентское приложение не показывает логотип, фирменный цвет и свои картинки, а внизу карты пишет «Работает на nextcupfree» (Service mark). Картинки и настройки при этом сохраняются: если функцию вернуть, всё снова видно гостю.

## Квоты (проверяет сервер)

| Квота | Бесплатно |
|---|---|
| `locations.max` | 1 |
| `registers.max` | 2 |
| `programs.max` | 1 |
| `broadcasts.perCustomerPerYear` | 1 |
| `broadcasts.perCustomerPerWeek` (жёсткий предел для всех тарифов) | 2 |
| `attrs.maxBytes` | 4096 |
| `images.max` (картинок у бизнеса, загрузка требует `branding`) | 20 |

Квоты рассылок — по скользящим 365 и 7 дням. Получатель учитывается в момент постановки рассылки в очередь, отменённые рассылки не считаются. Недельный предел считает и напоминания (см. «Напоминания»), годовая квота — только рассылки.

## Лимиты программы

- `maxPerOperation` — сколько единиц можно начислить за одну операцию.
- `maxPerDay` — сколько можно начислить клиенту за любые **скользящие 24 часа** (часового пояса у бизнеса пока нет).
- `cooldownMinutes` — сколько минут должно пройти между двумя начислениями; `0` — без ограничения. Правило «не чаще одной отметки в N часов» — это `cooldownMinutes: N·60`, например `240` для четырёх часов.
- `welcome` — сколько приветственных отметок (Welcome Stamp) сервер начисляет новому клиенту при первом скане ([ADR-0009](adr/0009-welcome-stamps.md)); `0` или нет поля — не начисляет. Отметки получает только клиент, созданный этим сканом, по каждой активной программе, действующей в точке кассы. Должно быть меньше самой дешёвой награды этого счётчика. В журнале это Operation вида `welcome` без сотрудника.
- `carryOver` — можно ли копить сверх стоимости награды (по умолчанию `false`). Если `false` и у счётчика есть награды, баланс не может превысить самую дорогую из них: начисление сверх этого отклоняется с `LIMIT_EXCEEDED`, `limit: "carryOver"`, а `allowed` говорит, сколько ещё можно начислить. Начисление не урезается.

Лимиты проверяются по порядку `maxPerOperation` → `carryOver` → `cooldownMinutes` → `maxPerDay`, в ответе — первое нарушение. `maxPerOperation`, `maxPerDay` и `cooldownMinutes` считают только начисления сотрудников (`accrual`), приветственные отметки в них не входят.

**Новая карта после награды** начинается всегда: списание вычитает стоимость награды, и карта продолжается с остатка (без переноса — с нуля). Отдельной настройки нет.

Виды Operation: `accrual` (начисление сотрудника), `welcome` (приветственные отметки), `redemption` (списание), `adjustment` (ручная корректировка). У `adjustment` есть поле `reason` — причина, которую указал владелец.

## Тестовое расширение

Пути `/_test/*` есть **только в тестовых сборках** сервера и mock-сервера и никогда не доступны в продакшене. Ими пользуются тесты на соответствие протоколу:

| Путь | Что делает |
|---|---|
| `POST /_test/reset` | удаляет все данные и сбрасывает сдвиг времени |
| `POST /_test/businesses` | создаёт бизнес с точками, кассами и программой; `plan` меняет бесплатный тариф (`features` заменяют функции, `quotas` дополняют квоты) |
| `POST /_test/staff-sessions` | создаёт сотрудника и выдаёт ему сессию (cookie) |
| `POST /_test/clock` | сдвигает время сервера, чтобы проверять лимиты |
| `GET /_test/notifications?customerId=` | уведомления, которые сервер отправил бы (в тестовой сборке ничего не доставляется), с payload и `confirmToken`; рассылка появляется, когда наступило время доставки получателю, напоминание — когда оно доставлено |
| `GET /_test/emails?to=` | письма, которые сервер отправил бы: вход, регистрация, приглашение, восстановление — с токенами |

## См. также

- [Архитектура](architecture.md) — где протокол живёт в monorepo
- [Глоссарий](../GLOSSARY.md) — термины сущностей протокола
- [ADR-0001](adr/0001-public-frontend-private-server.md) — протокол как единственная связь с сервером

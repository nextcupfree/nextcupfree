[← Архитектура](architecture.md) · [К README](../README.ru.md) · [Безопасность →](security.md)

# Протокол v0.1 — черновик

> **Статус: v0.1 (`0.1.7`), контракт закреплён.** Транспорт: REST + SSE. Весь протокол формально описан в [`packages/protocol/openapi/openapi.yaml`](../packages/protocol/openapi/openapi.yaml), документы вне HTTP — в [`packages/protocol/schemas`](../packages/protocol/schemas). Сервер реализует весь контракт. Этот документ задаёт смысл протокола.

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
| `INSUFFICIENT_BALANCE` | на счётчике меньше, чем стоит награда или чем списывается скидкой баллами |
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
{ "protocol": "0.1.7", "supports": ">=0.1.0 <0.2.0", "vapidPublicKey": "B...", "limits": { "queryMaxRows": 10000 } }
```

`vapidPublicKey` есть, только когда на сервере настроены уведомления. `planOffers` — что владелец может оплатить онлайн (см. «Оплата тарифа»); нет поля или пустой список — онлайн-оплата выключена. `socialProviders` — включённые на сервере провайдеры входа (`telegram`, `yandex`, `vk`, `google`, `apple`), см. «Вход через провайдеров»; нет поля или пустой список — вход через провайдеров выключен. `walletProviders` — включённые кошельки (`apple`, `google`), см. «Карты в Wallet»; нет поля или пустой список — карты в Wallet выключены.

**Версии.** Версия `0.1.0` вышла, когда сервер реализовал весь контракт, а фронтенды MVP его закрепили (бета-версии `0.1.0-beta.N` были до этого). Дальше совместимые дополнения повышают патч-версию (`0.1.x`), а несовместимые изменения — минорную (`0.2.0`), пока протокол не дошёл до `1.0.0`. Сервер, который реализует контракт не целиком, отвечает на нереализованные операции HTTP 501 `NOT_IMPLEMENTED`, и фронтенд показывает функцию недоступной.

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

**Имя гостя.** Гость может сам указать имя, чтобы кассир сверил карту. Имя — это соглашение о поле `attrs.client.name`, отдельного поля у клиента нет:

```json
"client": { "name": "Аня", "nameConsent": { "textVersion": "guest-name-v1", "at": "2026-12-12T10:00:00Z" } }
```

- `attrs.client.name` — от 1 до 40 символов, без пробелов по краям. Приложение гостя отправляет имя вместе с `nameConsent`: версией текста согласия и временем. Чтобы удалить имя, приложение отправляет `null` в оба поля.
- Имя необязательно и относится к одному бизнесу. Его видят сам гость и сотрудники этого бизнеса.
- Сервер имя не проверяет, поэтому приложение кассира считает его вводом гостя: показывает только строку, обрезает до 40 символов и не выполняет разметку. Имя помогает сверить карту, но ничего не доказывает: главным остаётся метка гостя.
- В ленте сканов и в событиях имени может не быть. Его отдают `GET /entities/customer/{id}` сотруднику и `GET /guest/cards` гостю.
- При объединении карт остаётся имя той карты, которая остаётся. При удалении данных гостя имя удаляется вместе с клиентом.

## Сущности

### Ядро

| Вид | Ключевые поля (кроме `id`, `attrs`, `createdAt`) |
|---|---|
| `business` | `name`, `plan: { id?, features: string[], quotas: {…} }` (действующий тариф, см. «Тариф и пробный период»), `trial: { status, endsAt? }` (пробный период), `paidPeriod: { status, endsAt? }` (оплаченный период, см. «Оплата тарифа»), `logoImageId?` (логотип, см. «Картинки и брендинг») |
| `location` | `name`, `address`, `timezone?` (часовой пояс IANA, например `Europe/Moscow`, для тихих часов; сервер проверяет имя), `coordinates?: { lat, lng }` (где точка, для карт в Wallet; см. «Карты в Wallet») |
| `register` | `locationId`, `name`, `code` (Register code, выдаёт сервер) |
| `staff` | `role: owner\|cashier`, `locationIds?` (точки кассира, см. «Точки программы и кассира»), `displayName`, `email?`, `locale?` (язык сотрудника; `email` и `locale` видят только сам сотрудник и Owner, см. «Языки»), `lowRatingEmails?` (письма о низких оценках, см. «Отзывы владельцу»; каждый Owner видит только свою настройку), `weeklyEmails?` (письмо недели, см. «Письмо недели»; видно так же) |
| `program` | `mechanic`, `counters`, `rewards`, `reminders?`, `referral?`, `tiers?`, `happyHours?`, `birthday?`, `locationIds?` (точки программы, см. «Точки программы и кассира»), `assetPack`, `active` |
| `customer` | `marker`, `pushReady`, `balances: { [programId]: { [counter]: number } }`, `balanceExpiresAt?: { [programId]: { [counter]: время } }` (когда сгорит баланс, см. «Баллы, чеки и сгорание»), `tiers?: { [programId]: { level, value, next? } }` (уровень, см. «Уровни»), `birthdayBonus?: { [programId]: статус }` (подарок ко дню рождения, без самой даты, см. «День рождения»), `offers?: [{ id, programId, counter, amount, expiresAt }]` (действующие предложения, см. «Персональные предложения»), `packs?` (абонементы, см. «Абонементы»), `lastSeenAt` |
| `segment` | `query` (язык отчётов, набор данных `customers`) |
| `broadcast` | `title`, `body`, `imageUrl?`, `url?`, `segmentId`, `surveyId?` (приглашение пройти опрос), `offer?: { programId, counter, amount, validDays }` (см. «Персональные предложения»), `scheduledAt?`, `status` |
| `image` | `contentType`, `bytes`, `width`, `height`, `url` (загружается через `POST /images`, см. «Картинки и брендинг») |
| `card-import` | `programId`, `counter`, `amount`, `label?`, `status`, `expiresAt`, `claimedAt?`, `customerId?` (создаётся командой `cardImport.create`, см. «Перенос карт») |
| `code-batch` | `programId`, `counter`, `status`, `issued`, `used`, `expiresAt`, `cancelledAt?` (создаётся командой `codeBatch.create`, см. «Коды в пакет») |
| `pack-type` | `title`, `units`, `price`, `active` (вид абонемента, см. «Абонементы») |
| `prepaid-pack` | `customerId`, `packTypeId`, `title`, `units`, `left`, `price`, `status`, `suggestedRefund?`, `refundAmount?`, `staffId`, `registerId`, `closedAt?` (создаётся командой `pack.sell`, см. «Абонементы») |
| `plan-payment` | `offerId`, `days`, `price`, `status`, `confirmationUrl?`, `paidFrom?`, `paidUntil?`, `staffId`, `settledAt?` (создаётся командой `planPayment.create`, см. «Оплата тарифа») |
| `feedback` | `customerId`, `rating`, `reasons?`, `text?`, `locationId?`, `staffId?`, `readAt?`, `resolvedAt?`, `note?` (отзыв гостя владельцу, см. «Отзывы владельцу») |
| `survey` | `title`, `questions`, `status: draft\|active\|closed`, `showAfterAccrual`, `reward?`, `responses`, `activatedAt?`, `closedAt?` (опрос, см. «Опросы») |
| `survey-response` | `surveyId`, `customerId`, `answers`, `rewardStatus?` (ответ гостя на опрос, см. «Опросы») |
| `partner` | `business` (партнёр), `myOffer?`, `theirOffer?`, `stats: { joined, firstPurchases }`, `sent` (партнёрство со стороны своего бизнеса, создаётся командой `partnerInvite.accept`, см. «Партнёры») |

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
  "reminders": { "almostThere": { "afterDays": 7 }, "winBack": { "afterDays": 30 } },
  "referral": { "counter": "stamps", "referrerBonus": 2, "friendBonus": 1, "maxPer30Days": 5 },
  "tiers": {
    "basis": "visits",
    "periodDays": 90,
    "levels": [
      { "id": "silver", "threshold": 5, "bonusPercent": 50, "attrs": { "public": { "title": "Серебро" } } },
      { "id": "gold", "threshold": 12, "bonusPercent": 100, "attrs": { "public": { "title": "Золото" } } }
    ]
  },
  "happyHours": { "windows": [{ "days": [1, 2, 3, 4, 5], "from": "15:00", "to": "17:00", "bonusPercent": 100 }] },
  "birthday": { "windowDays": 7, "counter": "stamps", "amount": 2, "greeting": true }
}
```

### Пример программы с баллами

```json
{
  "mechanic": "points",
  "counters": {
    "points": { "carryOver": true, "earn": { "basisPoints": 500 }, "spend": { "maxPercent": 30 }, "expireAfterDays": 180 }
  },
  "rewards": [
    { "id": "reward-1", "counter": "points", "cost": 150, "attrs": { "public": { "title": "Капучино" } } }
  ],
  "reminders": { "rewardWaiting": { "afterDays": 7 }, "expiring": { "beforeDays": 7 } }
}
```

Кэшбэк 5 % с чека, оплата баллами до 30 % чека, витрина с одной наградой, баланс сгорает через 180 дней без изменений, напоминание за 7 дней до сгорания (см. «Баллы, чеки и сгорание»).

Сервер использует только `counters` (лимиты, `welcome`, `carryOver`, `earn`, `spend`, `expireAfterDays`), `rewards[].counter`, `rewards[].cost`, `reminders`, `referral`, `tiers` (кроме названий уровней), `happyHours`, `birthday` и название награды `rewards[].attrs.public.title` в тексте напоминаний. `mechanic`, `assetPack` и `attrs` он хранит, не разбирая. Гость получает программу (скан, карты гостя) с `attrs` только области `public`.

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
- Создаются через CRUD только `location`, `register`, `program`, `segment`, `broadcast` (черновиком), `survey` (черновиком, нужна функция тарифа `surveys`), `pack-type` и `x-*`. Бизнес и владелец появляются при регистрации, сотрудники — по приглашению, клиенты — при скане (а также при поиске по Guest code, при переносе карты и по Referral link), операции, списания, абонементы, переносы карт, оплаты тарифа и партнёрства — командами, отзывы и ответы на опросы — запросом гостя. `operation`, `redemption`, `image`, `card-import`, `prepaid-pack` и `plan-payment` только читаются (картинки загружаются через `POST /images`); у `feedback` можно только отметить прочтение (`PATCH` с `{ "read": true }`) и удалить отзыв; `survey-response` можно только читать и удалять; у `partner` меняется только своё предложение (`myOffer`), а удаление заканчивает партнёрство для обоих бизнесов. `segment`, `broadcast`, `image`, `card-import`, `prepaid-pack`, `plan-payment`, `feedback`, `survey`, `survey-response` и `partner` видит только Owner.
- Страницы списка идут от старых записей к новым, кроме `feedback`, `survey`, `survey-response` и `prepaid-pack`: они идут от новых к старым.
- Удаление точки или кассы с историей переводит её в архив, программы — выключает (балансы и журнал остаются), вида абонемента — тоже выключает. Удаление картинки, которая была логотипом, убирает логотип. Перенос карты удаляется в любом статусе: ожидающая ссылка перестаёт работать, а операция уже забранного переноса остаётся. Клиента удаляет только сам гость (`DELETE /guest`).

Счётчики, операции, подтверждения и тариф через CRUD **не меняются**, только командами ядра.

### Точки программы и кассира

`locationIds` у программы и у кассира задаёт, в каких точках они действуют:

- поля нет — все точки бизнеса, в том числе добавленные позже;
- список — только эти точки бизнеса (чужая точка — `NOT_FOUND`);
- пустой список `[]` — `VALIDATION_FAILED` (`details.field: "locationIds"`), и при создании, и в `PATCH`.

В `PATCH` поле без значения ничего не меняет, а `"locationIds": null` возвращает программу или кассира ко всем точкам: после этого поля в ответе нет.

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
| `accrual.create` `{customerId, programId, counter, amount \| receiptAmount, registerId?}` | Cashier, Owner | начисление с проверкой лимитов: `amount` единиц или баллы за сумму чека `receiptAmount` (см. «Баллы, чеки и сгорание»). Создаёт Operation. Если указан `registerId`, касса получает событие `accrual.created`. Бонусы сервера (уровня, счастливых часов, ко дню рождения, за приглашение друга, от партнёра, за опрос, по предложению) пишутся тут же и возвращаются в `bonuses` (см. «Уровни», «Приглашение друга», «Партнёры») |
| `redemption.request` `{customerId, programId, rewardId \| (counter, amount, receiptAmount), registerId?}` | Cashier, Owner | награда или скидка баллами (см. «Баллы, чеки и сгорание»). Проверяет баланс и push-ready. Создаёт Redemption `pending` и отправляет служебное уведомление с одноразовым `confirmToken`. У клиента в программе может быть только одно ожидающее списание: новый запрос отменяет прежнее |
| `redemption.resend` `{redemptionId}` | гость, Cashier | повторно отправляет уведомление с новым `confirmToken` (старый перестаёт действовать), срок не продлевает |
| `redemption.cancel` `{redemptionId}` | Cashier, Owner | отменяет ожидающее списание: статус `cancelled`, касса и гость получают `redemption.expired` |
| `operation.adjust` `{customerId, programId, counter, amount, reason}` | Owner | ручная корректировка. Создаёт Operation `adjustment`. Лимиты и `carryOver` не действуют, баланс не может стать отрицательным (`INSUFFICIENT_BALANCE`) |
| `staff.invite` `{role, locationIds?}` | Owner | возвращает одноразовую ссылку-приглашение на 7 дней (`locationIds` — как в «Точки программы и кассира») |
| `broadcast.send` `{broadcastId}` | Owner | проверяет функцию тарифа, квоты, тихие часы и согласия, ставит рассылку в очередь (см. «Рассылки») |
| `cardImport.create` `{programId, counter, rows}` | Owner | создаёт переносы карт с личными ссылками, на любом тарифе (см. «Перенос карт») |
| `cardImport.link` `{cardImportId}` | Owner | выдаёт переносу новую ссылку на 90 дней, прежняя перестаёт работать (см. «Перенос карт») |
| `codeBatch.create` `{programId, counter, count}` | Owner | выпускает партию одноразовых кодов в пакет, на любом тарифе (см. «Коды в пакет») |
| `codeBatch.cancel` `{codeBatchId}` | Owner | отменяет партию: неиспользованные коды перестают работать (см. «Коды в пакет») |
| `pack.sell` `{customerId, packTypeId, units, price, registerId}` | Cashier, Owner | записывает продажу абонемента (см. «Абонементы») |
| `pack.use` `{packId, units, registerId}` | Cashier, Owner | списывает единицы абонемента после недавнего скана, без подтверждения гостя (см. «Абонементы») |
| `pack.undo` `{entryId}` | Cashier, Owner | отменяет последнюю продажу или списание в течение 10 минут (см. «Абонементы») |
| `pack.refund` `{packId, amount}` | Owner | записывает возврат денег и закрывает абонемент (см. «Абонементы») |
| `trial.start` (без тела) | Owner | включает пробный период платного тарифа на 14 дней, один раз на бизнес; возвращает бизнес (см. «Тариф и пробный период») |
| `planPayment.create` `{offerId}` | Owner | начинает оплату тарифа у платёжного провайдера; возвращает оплату с `confirmationUrl` (см. «Оплата тарифа») |
| `partnerInvite.create` (без тела) | Owner | выдаёт одноразовую ссылку-приглашение партнёра на 7 дней, прежняя перестаёт работать (см. «Партнёры») |
| `partnerInvite.accept` `{token}` | Owner | принимает ссылку-приглашение другого бизнеса; возвращает партнёрство (см. «Партнёры») |

## Рассылки

**Сегмент** — сохранённое правило отбора клиентов: `query` с `dataset: "customers"` и фильтрами `filters` по полям списка клиентов (`id`, `marker`, `pushReady`, `marketingConsent`, `lastSeenAt`, `createdAt`, `attrs.<область>.<путь>`). Другой набор данных или поле — `VALIDATION_FAILED`. Относительное время (`-30d`) считается от момента отправки рассылки. Остальные части запроса сегмент не использует. Сегмент без фильтров — все клиенты бизнеса. Сегмент, на который ссылается хоть одна рассылка, удалить нельзя (`VALIDATION_FAILED`).

**Рассылка** создаётся черновиком (`draft`). Черновик можно менять и удалять, `scheduledAt: null` снимает отложенную отправку, а `url: null` и `imageUrl: null` убирают ссылку и картинку, `offer: null` — персональное предложение. `PATCH {"status":"cancelled"}` без других полей отменяет черновик или рассылку в очереди.

`broadcast.send` проверяет по порядку:

1. функция тарифа `broadcasts` — без неё рассылки недоступны (`FEATURE_NOT_IN_PLAN`, `details.feature: "broadcasts"`);
2. рассылка есть в этом бизнесе (`NOT_FOUND`) и это черновик (`VALIDATION_FAILED`, `details.field: "status"`);
3. функции тарифа: `broadcasts.segments`, если у сегмента есть фильтры, и `broadcasts.scheduled`, если задан `scheduledAt` (`FEATURE_NOT_IN_PLAN`, `details.feature`);
4. `scheduledAt` не в прошлом (`VALIDATION_FAILED`, `details.field: "scheduledAt"`);
5. если задан `surveyId` (приглашение пройти опрос): функция тарифа `surveys` (`FEATURE_NOT_IN_PLAN`), затем опрос этого бизнеса в статусе `active` (`VALIDATION_FAILED`, `details.field: "surveyId"`, `details.reason: "notActive"`);
6. если задан `offer`: программа, счётчик и размер по-прежнему подходят (`VALIDATION_FAILED`, `details.field: "offer.<поле>"`, см. «Персональные предложения»);
7. получатели: клиенты сегмента, готовые к уведомлениям (Marketing consent этого бизнеса и подписка на уведомления); для приглашения пройти опрос — кроме тех, кто уже ответил. Клиенты сверх квоты `broadcasts.perCustomerPerYear` или жёсткого предела `broadcasts.perCustomerPerWeek` (в него входят и напоминания) пропускаются. Если готовых клиентов нет — `VALIDATION_FAILED` (`details.field: "segmentId"`), если все готовые сверх квоты — `QUOTA_EXCEEDED`.

Успешная отправка переводит рассылку в `queued` и записывает `recipients` — число отобранных клиентов. Дальше статус меняется сам: `sending` — пошла первая доставка, `sent` — получателей в очереди не осталось. `delivered` — сколько уведомлений передано в службу push.

**Время доставки.** Каждому получателю рассылка приходит в `scheduledAt` (или сразу). Если это время попадает в тихие часы (22:00–9:00 по местному времени), доставка переносится на 9:00. Местное время — часовой пояс точки, где клиент сканировал последним; если его нет — `Europe/Moscow`. Перед доставкой сервер проверяет получателя ещё раз: рассылка не отменена, клиент не удалён, согласие и подписка на месте, в действующем тарифе бизнеса всё ещё есть `broadcasts` (и `broadcasts.scheduled` для отложенной рассылки), а для приглашения пройти опрос — функция `surveys`, опрос всё ещё `active` и клиент на него не ответил; для рассылки с `offer` — программа включена и счётчик в ней есть. Иначе получатель пропускается: без согласия реклама не отправляется, а после окончания пробного периода рассылки из очереди не доставляются.

## Напоминания

**Reminder** (напоминание) — уведомление, которое сервер отправляет клиенту сам, по правилу программы. Владелец включает правила в `reminders` программы, по умолчанию все выключены. Сохранить правила можно на любом тарифе, но отправляет напоминания сервер только бизнесу, в действующем тарифе которого есть функция `reminders`. Гостям и кассирам `reminders` не показывается.

| Правило | Вид уведомления | Повод | `afterDays` |
|---|---|---|---|
| `almostThere` | `reminder.almostThere` | до следующей награды осталась одна отметка | 1–90 |
| `rewardWaiting` | `reminder.rewardWaiting` | отметок хватает на награду | 1–90 |
| `winBack` | `reminder.winBack` | клиент давно не сканировал | 7–365; ещё может быть `offer` (см. «Персональные предложения») |
| `expiring` | `reminder.expiring` | баланс скоро сгорит | `beforeDays` 1–30 |

Поздравление с днём рождения `reminder.birthday` — тоже напоминание, но правило для него не в `reminders`, а в блоке `birthday` программы (`greeting`), и ему нужна функция `birthday`, а не `reminders` (см. «День рождения»). Остальные правила этого раздела действуют и для него.

Нет ключа — правило выключено; `{}` или нет `reminders` — выключены все. `afterDays` вне диапазона — `VALIDATION_FAILED`, `details.field: "reminders.<правило>.afterDays"`. `expiring` можно включить, только если у какого-нибудь счётчика программы задан `expireAfterDays` (иначе `details.field: "reminders.expiring"`), и `beforeDays` должен быть меньше самого маленького `expireAfterDays` (`details.field: "reminders.expiring.beforeDays"`). `PATCH` с `reminders` заменяет блок целиком.

**Повод.** Сервер смотрит живых клиентов активных программ:

- по каждому счётчику с наградами и балансом `b > 0`: если `b` не меньше стоимости самой дешёвой награды — повод `rewardWaiting`, иначе если следующая награда стоит ровно `b + 1` — повод `almostThere` (если подходят оба, например награды за 6 и 10 при `b = 9`, — `rewardWaiting`). Время повода — последнее изменение этого баланса;
- `winBack`: время повода — последний скан клиента (`lastSeenAt`). Если `winBack` включён в нескольких активных программах, действует наименьший `afterDays`; на один повод клиент получает один `winBack`, а не по одному на программу;
- `expiring`: по каждому счётчику с `expireAfterDays` и балансом больше 0. Время повода — последнее изменение баланса; повод наступает за `beforeDays` дней до сгорания (`balanceExpiresAt`) и остаётся свежим до самого сгорания, а не 30 дней.

Повод наступает через `afterDays` дней после своего времени и остаётся свежим ещё 30 дней. По устаревшему поводу напоминание не отправляется: если владелец включит напоминания, гости, ушедшие год назад, их не получат.

**Одно напоминание на повод.** Новое начисление, списание, корректировка, приветственные отметки, перенос карты или объединение карт при восстановлении меняют баланс и начинают новый повод; новый скан начинает новый повод `winBack`.

**Это реклама.** Напоминания идут только клиентам, готовым к уведомлениям (Marketing consent этого бизнеса и подписка). Это не служебные уведомления. Когда повод наступил, сервер ставит напоминание в очередь, только если клиент:

1. не получал другого напоминания этого бизнеса за последние 24 часа;
2. не достиг предела `broadcasts.perCustomerPerWeek`: в него входят и получатели рассылок, и напоминания за скользящие 7 дней.

Иначе напоминание ждёт и пробует снова, пока повод свежий. Годовую квоту рассылок `broadcasts.perCustomerPerYear` напоминания не тратят.

**Доставка** — как у рассылок: время в тихие часы (22:00–9:00 по часовому поясу точки последнего скана, без него — `Europe/Moscow`) переносится на 9:00. Перед доставкой сервер проверяет ещё раз: клиент жив и готов к уведомлениям, программа активна и правило включено, повод тот же. Иначе напоминание пропускается. Пропускается оно и тогда, когда в действующем тарифе бизнеса больше нет `reminders`.

**Текст** пишет сервер на языке владельца бизнеса (см. «Языки»), с названием бизнеса и награды (в `expiring` — с балансом и датой сгорания). В уведомлении `kind` — вид напоминания и `businessId`, ссылки нет: нажатие открывает карту гостя в этом бизнесе.

### Функции тарифа

| Функция | Что открывает |
|---|---|
| `broadcasts` | рассылки вообще: без функции `broadcast.send` отказывает, а рассылки из очереди не доставляются |
| `broadcasts.segments` | рассылка по сегменту с фильтрами (без функции — только «все клиенты») |
| `broadcasts.scheduled` | отложенная рассылка (`scheduledAt`) |
| `reports.builder` | экран конструктора отчётов в админке; сам `POST /query` доступен на любом тарифе |
| `export` | `POST /export` |
| `branding` | загрузка картинок и логотип; гость видит логотип, фирменный цвет и свои картинки отметок, подписи сервиса нет (см. «Картинки и брендинг») |
| `reminders` | напоминания: без функции сервер их не ставит в очередь и не доставляет (см. «Напоминания») |
| `referrals` | приглашение друга: Referral link и бонусы за приглашение (см. «Приглашение друга») |
| `tiers` | уровни: бонус уровня к начислениям, гость видит свой уровень (см. «Уровни») |
| `happyHours` | счастливые часы: бонус к начислениям в окна расписания, гость видит расписание (см. «Счастливые часы») |
| `birthday` | день рождения: гость указывает дату, получает подарок с покупкой и поздравление (см. «День рождения») |
| `surveys` | опросы: создание и запуск, награда за ответ, приглашение пройти опрос рассылкой (см. «Опросы») |

## Персональные предложения

**Personal offer** (персональное предложение) — бонус со сроком, который клиент получает вместе с сообщением: «+1 к покупке до 5 января». Решение — [ADR-0020](adr/0020-personal-offers.md).

**Настройка.** Предложение прикрепляется к рассылке (`offer: { programId, counter, amount, validDays }`) или к правилу `winBack` программы (`reminders.winBack.offer: { counter, amount, validDays }`, программа — та же). `PATCH` рассылки с `"offer": null` убирает предложение; правило без `offer` работает без него.

| Поле | Что значит |
|---|---|
| `programId` | программа этого бизнеса (только у рассылки) |
| `counter` | счётчик программы |
| `amount` | сколько единиц добавить, 1–1000 и меньше самой дешёвой награды этого счётчика |
| `validDays` | сколько дней после отправки действует предложение, 1–30 |

Ошибки — `VALIDATION_FAILED` с `details.field: "offer.<поле>"` или `"reminders.winBack.offer.<поле>"`. `broadcast.send` проверяет предложение ещё раз: программа должна быть включена (`offer.programId`), счётчик — существовать (`offer.counter`), размер — подходить (`offer.amount`). Функции тарифа для предложений нет: они действуют там, где работают рассылки и напоминания.

**Когда появляется.** Сервер создаёт предложение вместе с отправкой уведомления, после повторной проверки получателя. Пропущенный получатель предложения не получает. Предложение действует до `expiresAt` — конца дня «день отправки + `validDays`» по местному времени клиента (как у тихих часов). К тексту уведомления сервер добавляет строку с размером и последним днём на языке владельца: «Бонус +1 к покупке. Последний день: 5 января.»

Напоминание `winBack` берёт предложение из программы, по правилу которой оно поставлено в очередь, в момент отправки. Если эта программа уже выключена или предложения в правиле нет, напоминание уходит без него.

**Кто видит.** `Customer.offers` — предложения включённых программ, которые ещё не использованы и не кончились, по возрастанию `expiresAt`; без них поля нет или список пуст. Поле видят и сотрудники, и сам гость.

**Бонус.** Начисление сотрудника клиенту в программе предложения до `expiresAt` записывает операцию `offer` с тем же сотрудником и кассой и закрывает предложение. Одно начисление закрывает не больше одного предложения — с самым ранним `expiresAt`; остальные ждут следующего начисления. Как и другие бонусы сервера ([ADR-0012](adr/0012-server-bonuses.md)), он не входит в лимиты кассы и значение уровня. При выключенном `carryOver` бонус урезается до свободного места и предложение закрывается; если места нет совсем, предложение остаётся до своего срока. Предложение на счётчик, которого в программе больше нет, пропускается.

Условия копируются при отправке: изменение рассылки, правила или тарифа уже отправленных предложений не меняет.

**Восстановление и удаление.** При объединении карт предложения переходят к оставшейся карте; из двух предложений одной рассылки остаётся то, что было у оставшейся карты. При удалении данных гостя предложения удаляются.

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
POST /guest/customers/{id}/referral-link → { url, code } — Referral link гостя (см. «Приглашение друга»)
POST /guest/referrals/accept         { code } → { businessId, cards } — принять приглашение друга
POST /guest/customers/{id}/feedback  { rating, reasons?, text? } → { id, createdAt } — отзыв владельцу (см. «Отзывы владельцу»)
POST /guest/customers/{id}/survey-responses { surveyId, answers } → { id, reward?, createdAt } — ответ на опрос (см. «Опросы»)
POST /guest/partner-offers/{partnerId}/join { customerId } → { businessId, cards } — получить карту у партнёра (см. «Партнёры»)
PUT  /guest/customers/{id}/birthday  { month, day, consent } → { month, day, setAt, changeableAt } — день рождения (см. «День рождения»)
POST /guest/customers/{id}/wallet-passes { programId, provider } → { provider, url, expiresAt? } — карта в Wallet (см. «Карты в Wallet»)
DELETE /guest/customers/{id}/birthday удалить день рождения
GET  /guest/recovery                 → { email? (маскированный), passkeys, social }
POST /guest/recovery/passkey/register/options | /verify   по желанию
POST /guest/recovery/passkey/login/options | /verify      восстановление на новом устройстве
POST /guest/recovery/email           { email } — по желанию
POST /guest/recovery/email/verify    { token }
POST /guest/card-imports/claim       { token } → { businessId, cards } — забрать перенос карты по ссылке
POST /guest/bag-codes/use            { code } → { businessId, cards } — получить отметку по коду в пакет
GET  /guest/customers/{id}/pack-entries → { entries } — история абонементов (см. «Абонементы»)
POST /guest/recovery/social/{provider}/start  { returnTo? } → { authorizeUrl, expiresAt } — «Привязать кабинет»
POST /guest/recovery/social/complete { state, params } → { outcome: linked | joined, returnTo?, cards }
DELETE /guest/recovery/social/{provider}       отвязать кабинет
DELETE /guest                        удаление данных (152-ФЗ)
```

- **Манифест.** Путь без расширения `.webmanifest`: тип задаёт заголовок `Content-Type`, а браузеру достаточно `<link rel="manifest">`.
- **Манифест с брендом.** `businessId` — карта, с которой гость устанавливает приложение. Если у устройства есть живой клиент в этом бизнесе и у бизнеса есть функция `branding`, в манифесте название бизнеса (`name`, первые 12 символов — `short_name`) и логотип вместо иконок сервиса. Логотип ставится, только если он квадратный и не меньше 192 точек, иначе иконки остаются сервисными. Во всех остальных случаях, в том числе для чужого или неизвестного бизнеса, манифест сервисный, без ошибки. Выбор делается при создании ссылки, повтор с тем же `Idempotency-Key` его сохраняет.
- **Повтор запроса Install link** с тем же `Idempotency-Key` возвращает ту же ссылку с тем же `expiresAt`, но токен может быть новым: сервер хранит токены только в виде хеша. Прежний токен после этого не действует, рабочая ссылка всегда одна. Если ссылка уже использована или истекла, повтор выдаёт новую ссылку.
- **Подтверждение списания** требует `confirmToken` из уведомления (ADR-0002): одной cookie устройства недостаточно, иначе гость мог бы подтвердить списание без уведомления.
- **Guest code** живёт 5 минут и обновляется на экране. Если у гостя ещё нет клиента в этом бизнесе, `lookup` на кассе создаёт его так же, как первый скан.
- **Восстановление.** Passkey и email гость привязывает по желанию. На новом устройстве после входа по passkey или по ссылке из письма устройство становится устройством того же гостя. Если у нового устройства уже были свои клиенты, они объединяются с восстановленными по бизнесам: балансы и журнал сохраняются.
- **Удаление данных** удаляет гостя, устройства, подписки, согласия, способы восстановления и клиентов во всех бизнесах. Операции и сканирования остаются у бизнесов без связи с человеком (их считают отчёты). У переносов карт, которые забрал этот гость, стираются метка (`label`) и связь с клиентом (`customerId`). Карты в Wallet аннулируются (см. «Карты в Wallet»). Остаток абонементов пропадает (см. «Абонементы»). Повтор с тем же `Idempotency-Key` и той же cookie устройства возвращает `204` и снова стирает cookie, хотя устройства уже нет; с другим ключом — `UNAUTHENTICATED`.

### Ссылки на клиентское приложение

Сервер формирует ссылки на клиентское приложение (`https://nextcupfree.com`) только по этим путям — они часть контракта:

| Путь | Где используется |
|---|---|
| `/q/<registerCode>` | QR-код кассы |
| `/redemptions/<redemptionId>` | `NotificationPayload.url` уведомления `redemption.confirm`; обработчик нажатия добавляет `?confirmToken=<token>` из того же уведомления |
| `/?install=<token>` | `start_url` манифеста Install link (`GET /manifest/{token}`); `id` манифеста постоянный — `"/"`, иначе каждая установка станет отдельным приложением |
| `/recover?token=<token>` | ссылка в письме восстановления; приложение передаёт токен в `POST /guest/recovery/email/verify` |
| `/claim?token=<token>` | `claimUrl` переноса карты (Claim link); приложение передаёт токен в `POST /guest/card-imports/claim` |
| `/bag?code=<code>` | QR-код в пакет (Bag code); приложение передаёт код в `POST /guest/bag-codes/use` |
| `/invite?code=<code>` | Referral link гостя; приложение передаёт код в `POST /guest/referrals/accept` |
| `/social/<provider>` | куда провайдер возвращает гостя после входа; приложение передаёт `state` и остальные параметры в `POST /guest/recovery/social/complete` |
| `/cards/<businessId>` | ссылка «Открыть карту» на обороте карты в Wallet |
| `/privacy#wallet` | ссылка на раздел политики о картах в Wallet на обороте карты |

### Ссылки на админку

Сервер формирует ссылки на админку (`https://admin.nextcupfree.com`) только по этим путям — они тоже часть контракта:

| Путь | Где используется |
|---|---|
| `/sign-in?token=<token>` | письма входа, регистрации бизнеса и приглашения (после `POST /auth/invite/accept`); админка передаёт токен в `POST /auth/email-link/verify` |
| `/invite/<token>` | `inviteUrl` из ответа `staff.invite`; админка передаёт токен в `POST /auth/invite/accept` |
| `/plan?payment=<id>` | куда платёжный провайдер возвращает владельца после оплаты тарифа; админка показывает статус оплаты `<id>` |
| `/partners/accept?token=<token>` | `url` из ответа `partnerInvite.create`; админка показывает пригласивший бизнес (`GET /partner-invites/{token}`) и передаёт токен в `partnerInvite.accept` |
| `/unsubscribe?token=<token>` | письмо недели; админка показывает кнопку и только по нажатию передаёт токен в `POST /weekly-email/unsubscribe` |
| `/account` | письмо недели: где включить и выключить письма |
| `/reports`, `/programs` | письмо недели: статистика и совет |
| `/social/<provider>` | куда провайдер возвращает сотрудника после входа; админка передаёт `state` и остальные параметры в `POST /auth/social/complete` |

### События гостя

`GET /guest/events` — тот же формат, что у кассы. Приходят только события клиентов этого гостя: `accrual.created`, `customer.pushReady`, `redemption.requested`, `redemption.confirmed`, `redemption.expired`, `pack.changed`.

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
POST /auth/social/{provider}/start { intent: signIn | signUp | link, businessName?, email?, locale? } → { authorizeUrl, expiresAt }
POST /auth/social/complete  { state, params } → { outcome: signedIn | linked | checkEmail, session?, identities? }
GET  /auth/social           → { identities }   (в сессии)
DELETE /auth/social/{provider}                  (в сессии)
POST /social/{provider}/return/{app}            форма провайдера (Apple) → 303 на /social/<provider> приложения
```

- Сессия сотрудника действует 30 дней с момента входа и не продлевается при работе. После этого любой запрос сотрудника отвечает `UNAUTHENTICATED`, и сотрудник входит заново. У cookie `ncf_staff` стоит `Max-Age=2592000` (30 дней).
- Ответ на запросы с email всегда `202`, чтобы нельзя было узнать, зарегистрирован ли адрес. Ссылка действует 15 минут и один раз.
- `verify` принимает токены всех писем: входа, регистрации (создаёт бизнес с бесплатным тарифом и владельца) и приглашения (создаёт сотрудника с личным аккаунтом).
- Язык писем: вход — `locale` сотрудника, регистрация — `locale` из запроса (без него `ru`), приглашение — `locale` пригласившего владельца (см. «Языки»).

## Касса

```
GET  /registers/{id}/events     SSE: scan.created, customer.pushReady, accrual.created,
                                      redemption.requested, redemption.confirmed, redemption.expired,
                                      pack.changed
GET  /registers/{id}/scans?since=…   лента за последние 30 минут
POST /registers/{id}/lookup     { guestCode } → customer   (запасной способ, камера; Guest code или Pass code)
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
| `operations` | все операции | `id`, `kind` (текст), `customerId`, `programId` (id), `counter` (текст), `amount`, `receiptAmount` (число; сумма чека в копейках, `null`, если её нет), `staffId`, `registerId`, `locationId` (id), `createdAt` (время) |
| `scans` | все сканы | `id`, `customerId`, `registerId`, `locationId` (id), `createdAt` (время скана) |
| `redemptions` | все списания | `id`, `customerId`, `programId` (id), `kind` (текст: `reward`, `discount`), `rewardId` (у скидки `null`), `counter`, `status` (текст), `cost`, `receiptAmount` (число), `staffId`, `registerId`, `locationId` (id), `requestedAt`, `expiresAt`, `confirmedAt`, `createdAt` (= `requestedAt`) (время) |
| `notifications` | служебные уведомления, уведомления рассылок и напоминания клиентам бизнеса | `id`, `kind` (текст: `redemption.confirm`, `broadcast`, `reminder.almostThere`, `reminder.rewardWaiting`, `reminder.winBack`, `reminder.expiring`, `reminder.birthday`, `referral.rewarded`, `pack.used`), `customerId`, `broadcastId` (id), `createdAt` (время) |
| `feedback` | отзывы владельцу | `id`, `customerId`, `locationId`, `staffId` (id), `rating` (число), `text` (текст), `readAt`, `resolvedAt`, `createdAt` (время) |
| `feedbackReasons` | причины оценок: одна строка на каждую причину отзыва; отзывов без причин здесь нет | `id` (id отзыва), `customerId`, `locationId`, `staffId` (id), `reason` (текст), `rating` (число), `createdAt` (время) |
| `packEntries` | записи абонементов | `id`, `packId`, `packTypeId`, `customerId` (id), `kind` (текст: `sale`, `use`, `undo`, `refund`, `forfeit`), `units`, `amount` (число, со знаком; `amount` в копейках), `staffId`, `registerId`, `locationId` (id), `createdAt` (время) |
| `entities:x-<вид>` | пользовательские сущности этого вида | `id`, `createdAt`, `updatedAt` (время), `attrs.<область>.<путь>` |

`customerId` — действующий клиент (после объединения карт при восстановлении), как в журнале операций. Строки удалённых гостей остаются обезличенными во всех наборах, кроме `customers`, `feedback` и `feedbackReasons`: отзывы удаляются вместе с данными гостя. Owner читает все области attrs.

`locationId` — точка кассы строки на момент запроса: если кассу перенести в другую точку, её история переходит вместе с ней. У строки без кассы (например, `adjustment`) — `null`. Это поле есть только в отчётах, в списках сущностей его нет. У отзывов `locationId` и `staffId` другие: они записаны в самом отзыве (см. «Отзывы владельцу») и не меняются. Заметки владельца к отзывам (`note`) в отчётах нет.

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
- **Порядок:** сначала `order` (только по выгружаемым колонкам), затем по `createdAt` и по `id` по возрастанию (в `feedbackReasons` ещё и по `reason`: у причин одного отзыва общий `id`), поэтому порядок строк всегда один и тот же.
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

Вид `view.type`: `number`, `line`, `bar`, `table` или `ratio` — доля: первая мера `query`, делённая на первую меру запроса `denominator`. `view.fold: "weekday"` сворачивает дни в дни недели, `view.format: "money"` показывает значения (копейки) в рублях, `"rating"` — среднюю оценку 1–5 с одним знаком после запятой, а линию рисует на постоянной шкале от 1 до 5. Описание с `mechanic` админка показывает, только пока есть включённая программа с этой механикой (например, отчёты по баллам и чекам — `"mechanic": "points"`). Часовой пояс админка подставляет сама, в описании его нет.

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

## Перенос карт

**Card import** (перенос карты) — отметки одного человека из прежней программы лояльности бизнеса (бумажной или другого сервиса), которые ждут, пока гость заберёт их по личной ссылке — **Claim link**. Владелец загружает файл в админке, каждая строка становится переносом со своей ссылкой, и владелец сам отправляет ссылки гостям (SMS, мессенджер) или показывает QR-код. Телефонов и email гостей сервис не хранит. Перенос доступен на любом тарифе.

```json
{ "id": "cim_01J…", "programId": "prg_01J…", "counter": "stamps", "amount": 4, "label": "Карта 101",
  "status": "waiting", "expiresAt": "2027-03-09T10:00:00Z", "createdAt": "2026-12-09T10:00:00Z",
  "claimUrl": "https://nextcupfree.com/claim?token=…" }
```

| Поле | Что значит |
|---|---|
| `programId`, `counter` | куда добавятся отметки |
| `amount` | сколько отметок, целое ≥ 1 |
| `label` | заметка владельца (номер старой карты или имя), 1–80 символов; нет — если пусто. Видит только Owner |
| `status` | `waiting` — ссылка работает; `claimed` — гость забрал; `expired` — `expiresAt` прошёл, а гость не забрал. Считается в момент чтения по времени сервера |
| `expiresAt` | когда перестанет работать текущая ссылка |
| `claimedAt`, `customerId` | когда и какому клиенту добавлены отметки; `customerId` — действующий клиент (после объединения карт при восстановлении), как в журнале операций. После `DELETE /guest` `customerId` и `label` стираются |
| `claimUrl` | `https://nextcupfree.com/claim?token=<token>`; только в ответах `cardImport.create` и `cardImport.link` и только у ожидающего переноса |

Переносы видит только Owner (кассиру — `FORBIDDEN`): `GET /entities/card-import` с фильтрами по `status`, `programId`, `label` (`contains`) и `createdAt`, `GET /entities/card-import/{id}`, `DELETE /entities/card-import/{id}`. Создать или изменить перенос через CRUD нельзя (`FORBIDDEN`), attrs у него нет.

### Загрузка строк

Файл CSV читает админка, сервер получает строки в JSON:

```json
{ "programId": "prg_01J…", "counter": "stamps",
  "rows": [ { "label": "Карта 101", "amount": 4 }, { "label": "Анна", "amount": 2 }, { "amount": 5 } ] }
```

`POST /commands/cardImport.create` проверяет по порядку, ошибка в любой строке отклоняет весь запрос:

1. роль: только Owner, кассиру — `FORBIDDEN`;
2. `programId` — активная программа этого бизнеса (`VALIDATION_FAILED`, `details.field: "programId"`);
3. `counter` есть в программе (`details.field: "counter"`);
4. в `rows` от 1 до 1000 строк (`details.field: "rows"`);
5. каждая строка по порядку: `rows.<i>.amount` — целое от 1 до стоимости самой дорогой награды счётчика, если `carryOver` выключен и у счётчика есть награды, иначе от 1 до 10 000 (`details.field: "rows.<i>.amount"`, `details.limit`); `rows.<i>.label` после обрезки пробелов не длиннее 80 символов (`details.field: "rows.<i>.label"`);
6. квота `cardImports.max`: ожидающие переносы бизнеса вместе с новыми строками (`QUOTA_EXCEEDED`, `details.quota`, `details.limit`). Забранные и истёкшие переносы не считаются.

Ответ — `{ "cardImports": [...] }` в порядке `rows`, у каждого `claimUrl`. Ссылка действует 90 дней. Сервер хранит только хеш токена, поэтому ссылки видны только в этом ответе: админка сразу предлагает скачать файл со ссылками. **Повтор** с тем же `Idempotency-Key` возвращает те же переносы (те же `id` и `expiresAt`) с новыми токенами у ожидающих, прежние ссылки перестают работать (как у Install link). У переносов, которые уже не ждут, `claimUrl` нет.

`POST /commands/cardImport.link` `{ cardImportId }` — новая ссылка для одного переноса: чужой или неизвестный — `NOT_FOUND`, забранный — `VALIDATION_FAILED` (`details.field: "status"`). Иначе новый токен, `expiresAt` = сейчас + 90 дней, прежняя ссылка перестаёт работать; истёкший перенос снова становится `waiting`. Повтор с тем же ключом возвращает тот же перенос и `expiresAt` с новым токеном.

### Как гость забирает перенос

Гость открывает `/claim?token=<token>`, приложение вызывает `POST /guest/card-imports/claim` `{ token }`. Если у устройства нет cookie, сервер создаёт гостя и устройство, как при первом скане; при отказе они не создаются. Ошибка — `VALIDATION_FAILED`, `details.field: "token"`, `details.reason`:

| `reason` | Когда |
|---|---|
| `unknown` | токена нет: неверный, заменённый новой ссылкой или перенос удалён |
| `expired` | `expiresAt` прошёл |
| `used` | перенос забрал другой гость. Если его забрал этот же гость, ответ снова `200`, ничего не меняется |
| `program` | программа выключена или удалена; ссылка продолжает работать, и после включения программы гость сможет забрать перенос |

Успех, одной транзакцией:

- у гостя есть клиент в этом бизнесе — к его счётчику добавляется Operation `import` на `amount`;
- клиента нет — он создаётся (новый Guest marker, без приветственных отметок: их получает только клиент, созданный сканом) и получает ту же операцию;
- лимиты программы и `carryOver` не действуют, как у ручной корректировки;
- перенос становится `claimed`.

Ответ — `{ "businessId": "biz_…", "cards": [...] }`: бизнес переноса и все карты гостя; приложение сразу открывает карту этого бизнеса. Перенос меняет баланс, поэтому начинает новый повод для напоминаний. Отзыв после переноса не предлагается: его просит только начисление на кассе.

## Коды в пакет

**Bag code** (код в пакет) — одноразовый QR-код на бумаге, который кладут в пакет с доставкой или заказом навынос. Гость сканирует его и получает одну отметку без кассира ([ADR-0022](adr/0022-bag-codes.md)). Владелец выпускает коды партиями — **Code batch** (партия кодов) — и сразу печатает. Доступно на любом тарифе.

```json
{ "id": "cbt_01J…", "programId": "prg_01J…", "counter": "stamps", "status": "active",
  "issued": 24, "used": 3, "expiresAt": "2027-03-29T10:00:00Z", "createdAt": "2026-12-29T10:00:00Z",
  "links": ["https://nextcupfree.com/bag?code=…"] }
```

| Поле | Что значит |
|---|---|
| `programId`, `counter` | куда добавляются отметки; один код — одна единица счётчика |
| `status` | `active` — коды работают; `cancelled` — партию отменил владелец; `expired` — `expiresAt` прошёл. Считается в момент чтения по времени сервера |
| `issued`, `used` | сколько кодов выпущено и сколько использовано |
| `expiresAt` | до какого времени работают коды: 90 дней от выпуска |
| `cancelledAt` | когда партию отменили |
| `links` | ссылки неиспользованных кодов; только в ответе `codeBatch.create` |

Партии видит только Owner (кассиру — `FORBIDDEN`): `GET /entities/code-batch` с фильтрами по `status`, `programId` и `createdAt`, `GET /entities/code-batch/{id}`. Создать, изменить или удалить партию через CRUD нельзя (`FORBIDDEN`), attrs у неё нет.

### Выпуск и отмена

`POST /commands/codeBatch.create` `{ programId, counter, count }` проверяет по порядку:

1. роль: только Owner, кассиру — `FORBIDDEN`;
2. `programId` — активная программа этого бизнеса (`VALIDATION_FAILED`, `details.field: "programId"`);
3. `counter` есть в программе и у него нет кэшбэка `earn` (`details.field: "counter"`);
4. `count` — целое от 1 до 480 (`details.field: "count"`);
5. квота `bagCodes.max`: неиспользованные коды действующих партий бизнеса вместе с новыми (`QUOTA_EXCEEDED`, `details.quota`, `details.limit`). Использованные, отменённые и истёкшие коды не считаются.

Ответ — партия с `links`. Сервер хранит только хеши кодов, поэтому ссылки видны только в этом ответе: админка сразу предлагает их напечатать. **Повтор** с тем же `Idempotency-Key` возвращает ту же партию (те же `id` и `expiresAt`) с новыми кодами вместо неиспользованных, прежние перестают работать. Если партия уже не `active`, `links` пустой.

`POST /commands/codeBatch.cancel` `{ codeBatchId }`: чужая или неизвестная партия — `NOT_FOUND`, партия не `active` — `VALIDATION_FAILED` (`details.field: "status"`). Иначе неиспользованные коды сразу перестают работать, а выданные отметки остаются.

### Как гость использует код

Гость открывает `/bag?code=<code>`, приложение вызывает `POST /guest/bag-codes/use` `{ code }`. Если у устройства нет cookie, сервер создаёт гостя и устройство, как при первом скане. Проверки по порядку, ошибка кода — `VALIDATION_FAILED`, `details.field: "code"`, `details.reason`:

| `reason` | Когда |
|---|---|
| `unknown` | кода нет: неверный или заменённый повтором выпуска |
| `used` | код использовал другой гость. Если его использовал этот же гость, ответ снова `200`, ничего не меняется |
| `cancelled` | партия отменена |
| `expired` | `expiresAt` прошёл |
| `program` | программа выключена; после включения код снова работает |

Дальше — лимиты, ошибка `LIMIT_EXCEEDED` с `details.limit` и `details.allowed: 0`:

1. `carryOver` — на карте нет места: `carryOver` счётчика выключен, и баланс уже равен стоимости самой дорогой награды;
2. `maxPerDay` — в программе задан `maxPerDay`, и начисления сотрудников вместе с кодами за последние 24 часа его исчерпали;
3. `bagCodesPerDay` — `maxPerDay` не задан, и клиент уже использовал 5 кодов на этот счётчик за последние 24 часа.

У двух последних есть `details.retryAfterSeconds`. `maxPerOperation` и `cooldownMinutes` не проверяются. **Отказ ничего не меняет:** код не тратится, гость, устройство и клиент не создаются.

Успех, одной транзакцией:

- клиента в этом бизнесе нет — он создаётся с приветственными отметками всех активных программ, как при первом скане, но без кассы;
- к счётчику добавляется Operation `bagCode` на 1, без `staffId` и `registerId`;
- `lastSeenAt` клиента обновляется; скан не создаётся, и касса ничего не получает;
- бонусов сервера нет: уровень, счастливые часы, день рождения, приглашение, партнёр, опрос и персональное предложение ждут начисления сотрудника. Значение уровня и лимиты начислений сотрудника коды не считают;
- код становится использованным.

Ответ — `{ "businessId": "biz_…", "cards": [...] }`: бизнес кода и все карты гостя; приложение сразу открывает карту этого бизнеса. Код меняет баланс, поэтому начинает новый повод для напоминаний. Отзыв после кода не предлагается.

После `DELETE /guest` код остаётся использованным, но связь с клиентом стирается.

## Абонементы

**Prepaid pack** (абонемент) — несколько единиц товара, которые клиент оплатил на кассе заранее и забирает по одной: «10 кофе по цене 8» ([ADR-0023](adr/0023-prepaid-packs.md)). Абонементы не связаны с программами: отметки, лимиты начислений, уровни, напоминания и сгорание их не касаются. Доступны на любом тарифе. Деньги и чеки проходят через кассу бизнеса, сервер только ведёт запись.

### Вид абонемента

`pack-type` — что владелец предлагает купить:

```json
{ "id": "pkt_01J…", "title": "10 кофе", "units": 10, "price": { "amount": 160000, "currency": "RUB" },
  "active": true, "createdAt": "2026-12-29T10:00:00Z" }
```

| Поле | Правило |
|---|---|
| `title` | 1–60 символов, пробелы по краям сервер убирает |
| `units` | целое от 2 до 100 |
| `price` | цена всего абонемента: `amount` — от 1 до 100 000 000 копеек, `currency` — `RUB` |
| `active` | можно ли продавать; по умолчанию `true`. Включённых видов у бизнеса не больше 10: `VALIDATION_FAILED`, `details.field: "active"`, `details.reason: "tooMany"` |

Создаёт и меняет вид только Owner (`POST` и `PATCH /entities/pack-type`), читают Owner и Cashier. `DELETE` выключает вид, как у программы: записи о продажах ссылаются на него. Attrs у вида нет. Изменения не касаются уже проданных абонементов.

### Проданный абонемент

`prepaid-pack` — абонемент клиента с условиями на момент продажи. Список и отдельную запись через CRUD видит только Owner (кассиру — `FORBIDDEN`); фильтры — `status`, `customerId`, `packTypeId`, `createdAt`. Создать, изменить или удалить его через CRUD нельзя (`FORBIDDEN`), attrs у него нет. Список идёт от новых к старым.

```json
{ "id": "ppk_01J…", "packTypeId": "pkt_01J…", "customerId": "cus_01J…", "title": "10 кофе", "units": 10, "left": 7,
  "price": { "amount": 160000, "currency": "RUB" }, "status": "active", "suggestedRefund": 112000,
  "staffId": "stf_01J…", "registerId": "reg_01J…", "createdAt": "2026-12-29T10:00:00Z" }
```

| `status` | Когда |
|---|---|
| `active` | остались единицы |
| `used` | все единицы выданы |
| `refunded` | владелец записал возврат; сумма — в `refundAmount` |
| `cancelled` | продажу отменили |
| `forfeited` | гость удалил свои данные, когда единицы ещё оставались |

`staffId` и `registerId` — кто и где продал. `suggestedRefund` есть только у `active`: `ceil(price × left / units)` в копейках. `closedAt` есть у всех статусов, кроме `active`. `left` у закрытого абонемента — 0.

### Записи

Каждое изменение — неизменяемая **Pack entry** (запись абонемента):

| `kind` | `units` | `amount`, копейки | Кто |
|---|---|---|---|
| `sale` | + все единицы | + цена | сотрудник |
| `use` | − выданные единицы | 0 | сотрудник |
| `undo` | обратное отменённой записи | обратное отменённой записи | сотрудник; `undoes` — id отменённой записи |
| `refund` | − остаток | − сумма возврата | Owner |
| `forfeit` | − остаток | 0 | сервер, без сотрудника |

Сумма `units` всех записей абонемента равна его `left`. Поэтому сумма `units` по бизнесу — сколько единиц он ещё должен гостям.

### Команды

Ответ каждой команды — `{ "pack": prepaid-pack, "entry": запись }`. Кассир работает только с кассами своих точек (`FORBIDDEN`). Чужие и неизвестные id — `NOT_FOUND`.

`POST /commands/pack.sell` `{ customerId, packTypeId, units, price, registerId }` — Cashier и Owner. Записывает продажу после того, как гость заплатил. `units` и `price` — условия, которые видел кассир. Проверки по порядку: клиент, касса и её точка, вид; дальше `VALIDATION_FAILED`:

1. вид включён (`details.field: "packTypeId"`, `details.reason: "inactive"`);
2. `units` и `price` совпадают с видом (`details.field: "price"`, `details.reason: "changed"`): владелец мог поменять цену, пока карточка была открыта;
3. у клиента меньше 10 абонементов в статусе `active` (`details.field: "customerId"`, `details.reason: "tooMany"`).

`POST /commands/pack.use` `{ packId, units, registerId }` — Cashier и Owner. Списывает единицы. Проверки по порядку: абонемент, касса и её точка, дальше:

1. `units` — целое от 1 (`VALIDATION_FAILED`, `details.field: "units"`);
2. абонемент `active` (`VALIDATION_FAILED`, `details.field: "packId"`, `details.reason: "closed"`);
3. единиц хватает (`INSUFFICIENT_BALANCE`, `details.balance`, `details.cost`);
4. у клиента есть скан этой кассы за последние 15 минут (`VALIDATION_FAILED`, `details.field: "packId"`, `details.reason: "noScan"`). Поиск по Guest code или Pass code на этой кассе — тоже скан.

Push-ready не нужен, подтверждения гостя нет. Если у гостя есть подписка на уведомления, он получает служебное уведомление `pack.used` («10 кофе: −1, осталось 7»), согласие на рассылки для него не нужно. Списание последней единицы переводит абонемент в `used`.

`POST /commands/pack.undo` `{ entryId }` — Cashier и Owner. Отменяет последнюю неотменённую запись `sale` или `use`. Касса — та же, что у отменяемой записи. Проверки по порядку, `VALIDATION_FAILED` с `details.field: "entryId"`:

1. запись — `sale` или `use`, она последняя неотменённая, и абонемент `active` или `used` (`details.reason: "notLast"`);
2. с записи прошло меньше 10 минут (`details.reason: "tooLate"`).

Отмена списания возвращает единицы (и статус `active`), отмена продажи переводит абонемент в `cancelled`.

`POST /commands/pack.refund` `{ packId, amount }` — только Owner (проверяется первым). Записывает, что владелец вернул деньги, и закрывает абонемент целиком. Абонемент не `active` — `VALIDATION_FAILED`, `details.field: "packId"`, `details.reason: "closed"`; `amount` — от 0 до цены в копейках (`details.field: "amount"`).

### Что видят кассир и гость

У клиента (`Customer`, в ленте, в поиске, в событиях и на карте гостя) есть `packs` — его абонементы в этом бизнесе, сначала старые: все `active`, а также `used`, пока последнее списание ещё можно отменить. Нет поля или пустой список — абонементов нет.

```json
{ "id": "ppk_01J…", "title": "10 кофе", "units": 10, "left": 7, "price": { "amount": 160000, "currency": "RUB" },
  "status": "active", "createdAt": "2026-12-29T10:00:00Z",
  "undo": { "entryId": "pen_01J…", "kind": "use", "units": 1, "until": "2026-12-29T10:15:00Z" } }
```

`undo` — запись, которую сейчас отменит `pack.undo`; поля нет, если отменять нечего.

После каждой команды касса (если она есть у записи) и гость получают событие `pack.changed`: `{ customer, pack, entry }`, где `customer` — с новым списком `packs`, а `pack` — `{ id, title, units, left, status }`.

`GET /guest/customers/{id}/pack-entries` → `{ "entries": [...] }` — последние 50 записей абонементов этой карты, сначала новые: `{ id, packId, title, kind, units, createdAt }`. Сотрудника и суммы гость не видит.

При объединении карт абонементы переходят к действующему клиенту. При `DELETE /guest` активные абонементы получают запись `forfeit` и статус `forfeited`; записи остаются у бизнеса без связи с человеком.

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
| `cardImports.max` (ожидающих переносов карт у бизнеса, жёсткий предел для всех тарифов) | 10 000 |
| `bagCodes.max` (неиспользованных кодов в пакет у бизнеса, жёсткий предел для всех тарифов) | 5000 |
| `partners.max` (партнёрств у бизнеса; на платном и пробном тарифе — 10) | 2 |

Нет квоты в тарифе — нет и ограничения. Квоты рассылок действуют, только когда в тарифе есть `broadcasts`. Квоты рассылок — по скользящим 365 и 7 дням. Получатель учитывается в момент постановки рассылки в очередь, отменённые рассылки не считаются. Недельный предел считает и напоминания (см. «Напоминания»), годовая квота — только рассылки.

## Тариф и пробный период

Тариф хранится как данные: функции (`features`) и квоты (`quotas`). Сохранённый тариф бизнеса меняет только оператор сервиса: при регистрации это бесплатный тариф `free`, платный оператор записывает с `id: "paid"` (или другим id). Бесплатный тариф бессрочный, число клиентов на нём не ограничено. Владелец может сам оплатить платный тариф на срок (см. «Оплата тарифа»).

**Пробный период** (Trial) — 14 дней всех платных функций. Владелец включает его сам командой `trial.start`, один раз на бизнес. Пробный тариф (`id: "trial"`) — копия платного шаблона, снятая в момент включения.

**Оплаченный период** (Paid period) — время, на которое владелец сам оплатил платный тариф (см. «Оплата тарифа»).

**Действующий тариф** — тот, что показывает `business.plan` и по которому сервер проверяет функции и квоты. Сервер считает его по своему времени (в тестовых сборках его двигает `/_test/clock`), по порядку:

1. сохранённый тариф не `free` — он и действует: тариф, назначенный оператором, главнее всего;
2. оплаченный период ещё идёт — платный тариф (`id: "paid"`, копия платного шаблона, снятая при последней успешной оплате);
3. пробный период ещё идёт — пробный тариф;
4. иначе — сохранённый тариф.

Пробный и оплаченный периоды заканчиваются ровно в `trial.endsAt` и `paidPeriod.endsAt`, без отдельной задачи на сервере.

`business.trial`:

| Сохранённый тариф | Пробный период | `status` | `endsAt` |
|---|---|---|---|
| не `free` | любой | `unavailable` | нет |
| `free`, но была успешная оплата тарифа | любой | `unavailable` | нет |
| `free` | не включали | `available` | нет |
| `free` | идёт | `active` | конец пробного периода |
| `free` | закончился | `ended` | конец пробного периода |

`trial.start` проверяет по порядку:

1. роль: только Owner, кассиру — `FORBIDDEN`;
2. `trial.status` равен `available`. Иначе `VALIDATION_FAILED` с `details.field: "trial"` и `details.reason`: `used` (пробный период идёт или закончился) или `paidPlan` (`unavailable`: тариф назначил оператор или тариф уже оплачивали).

Успех: пробный период идёт ровно 14 × 24 часа с текущего момента, ответ — бизнес с `trial.status: "active"` и пробным тарифом. Повтор с тем же `Idempotency-Key` возвращает тот же ответ.

**Что открывает платный и пробный тариф:** все функции из «Функций тарифа», снятые квоты на точки, кассы и программы и 10 партнёрств вместо 2. Жёсткий предел `broadcasts.perCustomerPerWeek` остаётся.

**После окончания пробного или оплаченного периода** или когда оператор убрал функцию из тарифа, настройки и данные сохраняются, а тариф ограничивает только действия:

| Что | После понижения тарифа |
|---|---|
| точки, кассы и программы сверх квоты | продолжают работать; создать (или включить) ещё нельзя — обычные проверки квот |
| партнёрства сверх квоты `partners.max` | продолжают работать; новые ссылки-приглашения не принимаются |
| черновики рассылок и сегменты | сохраняются и меняются; `broadcast.send` — `FEATURE_NOT_IN_PLAN` |
| рассылки в очереди и отложенные | недоставленные получатели пропускаются в момент доставки |
| отправленные персональные предложения | действуют до своего срока |
| правила напоминаний | сохраняются; новых напоминаний нет, уже поставленные в очередь пропускаются |
| брендинг, картинки, логотип | сохраняются; гость видит обычную карту (`PublicBusiness.branding`) |
| сохранённые отчёты, конструктор, выгрузка | сохраняются; закрыты обычными проверками функций |

## Оплата тарифа

Владелец сам оплачивает платный тариф заранее, на срок — **оплаченный период**. Автопродления нет, карты не сохраняются: новая оплата продлевает период, а когда он кончается, бизнес сам возвращается на бесплатный тариф (см. «После окончания пробного или оплаченного периода»). Тариф, назначенный оператором, по-прежнему меняет только оператор.

**Предложения тарифа** (Plan offer) задаёт оператор сервиса, они приходят в `/meta`:

```json
{
  "planOffers": [
    { "id": "month", "days": 30, "price": { "amount": 99000, "currency": "RUB" } },
    { "id": "year", "days": 365, "price": { "amount": 990000, "currency": "RUB" } }
  ]
}
```

`amount` — в копейках. Период длится ровно `days` × 24 часа. Нет `planOffers` или список пуст — онлайн-оплата выключена: платёжный провайдер не подключён, платный тариф назначает оператор.

**Оплата тарифа** (Plan payment) — одна попытка владельца оплатить предложение. `POST /commands/planPayment.create` `{ offerId }` проверяет по порядку:

1. роль: только Owner, кассиру — `FORBIDDEN`;
2. `offerId` есть в `planOffers` — иначе `VALIDATION_FAILED`, `details.field: "offerId"`, `details.reason: "unknown"` (в том числе когда онлайн-оплата выключена);
3. сохранённый тариф — `free`, иначе `details.field: "plan"`, `details.reason: "operatorPlan"` (тариф назначил оператор);
4. текущий оплаченный период кончается не позже чем через 365 дней — иначе `details.field: "plan"`, `details.reason: "tooFarAhead"`, `details.limit: 365` (защита от двойной оплаты).

Ответ — оплата в статусе `pending` с `confirmationUrl`: это страница оплаты у платёжного провайдера, админка отправляет туда владельца. После оплаты (или отказа) провайдер возвращает владельца на `/plan?payment=<id>` админки. Повтор с тем же `Idempotency-Key` возвращает тот же ответ. Чек по 54-ФЗ выдаёт провайдер: сервер передаёт ему email владельца и описание «Тариф nextcupfree, N дней», а в оплате email не хранит.

`plan-payment`:

| Поле | Что значит |
|---|---|
| `offerId`, `days`, `price` | условия предложения в момент оплаты |
| `status` | `pending` — ждём ответа провайдера; `succeeded` — деньги получены, период продлён; `canceled` — оплата не прошла или владелец отказался, ничего не изменилось |
| `confirmationUrl` | страница оплаты; только пока `pending` |
| `paidFrom`, `paidUntil` | какой период купила оплата; только у `succeeded` |
| `staffId` | владелец, который начал оплату |
| `settledAt` | когда провайдер сообщил результат |

Оплата остаётся `pending`, пока провайдер не сообщит результат; срока у `pending` нет. Сервер сам спрашивает провайдера о незавершённых оплатах. Завершённая оплата больше не меняется.

**Успешная оплата** за один шаг: `paidFrom` = позднее из «сейчас» и конца текущего оплаченного периода, `paidUntil` = `paidFrom` + `days` × 24 часа, оплаченный период бизнеса кончается в `paidUntil`, платный тариф снимается с текущего платного шаблона. Если идёт пробный период, он сразу заканчивается и больше не возвращается. `business.paidPeriod`:

| Успешные оплаты | `status` | `endsAt` |
|---|---|---|
| не было | `none` | нет |
| последний `paidUntil` позже «сейчас» | `active` | `paidUntil` |
| последний `paidUntil` уже прошёл | `ended` | `paidUntil` |

Оплаты видит только Owner (кассиру — `FORBIDDEN`): `GET /entities/plan-payment` с фильтрами по `status` и `createdAt`, `GET /entities/plan-payment/{id}`. Изменить или удалить оплату нельзя.

**В тестовых сборках** провайдер имитируется: `POST /_test/plan-payments/{id}/settle` `{ result: "succeeded" | "canceled" }` сообщает результат по тем же правилам, что и настоящий провайдер. `confirmationUrl` ведёт на имитацию страницы оплаты: в mock-сервере — `/_dev/checkout/{id}` с кнопками «Оплатить» и «Отказаться», в тестовой сборке сервера — сразу на адрес возврата (оплата остаётся `pending` до `settle`).

## Лимиты программы

- `maxPerOperation` — сколько единиц можно начислить за одну операцию.
- `maxPerDay` — сколько можно начислить клиенту за любые **скользящие 24 часа** (часового пояса у бизнеса пока нет).
- `cooldownMinutes` — сколько минут должно пройти между двумя начислениями; `0` — без ограничения. Правило «не чаще одной отметки в N часов» — это `cooldownMinutes: N·60`, например `240` для четырёх часов.
- `welcome` — сколько приветственных отметок (Welcome Stamp) сервер начисляет новому клиенту при первом скане ([ADR-0009](adr/0009-welcome-stamps.md)); `0` или нет поля — не начисляет. Отметки получает только клиент, созданный этим сканом, по каждой активной программе, действующей в точке кассы. Должно быть меньше самой дешёвой награды этого счётчика. В журнале это Operation вида `welcome` без сотрудника.
- `carryOver` — можно ли копить сверх стоимости награды (по умолчанию `false`). Если `false` и у счётчика есть награды, баланс не может превысить самую дорогую из них: начисление сверх этого отклоняется с `LIMIT_EXCEEDED`, `limit: "carryOver"`, а `allowed` говорит, сколько ещё можно начислить. Начисление не урезается.

Лимиты проверяются по порядку `maxPerOperation` → `carryOver` → `cooldownMinutes` → `maxPerDay`, в ответе — первое нарушение. `maxPerOperation`, `maxPerDay` и `cooldownMinutes` считают только начисления сотрудников (`accrual`), приветственные отметки в них не входят. Отметка по коду в пакет проверяется по своим правилам (см. «Коды в пакет»).

**Новая карта после награды** начинается всегда: списание вычитает стоимость награды, и карта продолжается с остатка (без переноса — с нуля). Отдельной настройки нет.

Виды Operation: `accrual` (начисление сотрудника), `welcome` (приветственные отметки), `redemption` (списание), `adjustment` (ручная корректировка), `import` (перенос карты: гость забрал отметки по Claim link), `bagCode` (отметка по коду в пакет), `expiry` (сгорание баланса, пишет сервер), `tier` (бонус уровня), `happyHour` (бонус счастливых часов), `birthday` (подарок ко дню рождения), `referral` (бонус за приглашение друга), `partner` (бонус от партнёра), `survey` (награда за опрос) и `offer` (бонус по персональному предложению) — их сервер пишет вместе с начислением сотрудника ([ADR-0012](adr/0012-server-bonuses.md), [ADR-0013](adr/0013-happy-hours-birthday.md), [ADR-0014](adr/0014-surveys.md), [ADR-0015](adr/0015-partners.md), [ADR-0020](adr/0020-personal-offers.md)). Лимиты `maxPerOperation`, `maxPerDay`, `cooldownMinutes` и значение уровня считают только `accrual`. У `adjustment` есть поле `reason` — причина, которую указал владелец. У `import` `staffId` — владелец, создавший перенос, кассы нет. У `expiry` и `bagCode` нет ни сотрудника, ни кассы. У начисления за чек и у списания скидкой есть `receiptAmount`.

## Баллы, чеки и сгорание

Три настройки счётчика программы. Их можно задать любому счётчику, механика `points` (баллы) использует все три, механика `stamps` — только сгорание.

**Кэшбэк** `earn: { basisPoints }` (1–10000, сотые доли процента: `500` — 5 %). Кассир передаёт в `accrual.create` вместо `amount` сумму чека `receiptAmount` в копейках (1–100 000 000, то есть до 1 000 000 ₽), сервер сам считает баллы: `floor(receiptAmount × basisPoints / 1 000 000)`. Например, 5 % с чека 500 ₽: `50000 × 500 / 1 000 000 = 25` баллов. Проверки по порядку:

1. ровно одно из `amount` и `receiptAmount` — иначе `VALIDATION_FAILED`, `details.field: "amount"`;
2. счётчик есть в программе (как сейчас);
3. у счётчика есть `earn` — иначе `VALIDATION_FAILED`, `details.field: "receiptAmount"`, `details.reason: "noEarnRule"`;
4. получается хотя бы 1 балл — иначе `VALIDATION_FAILED`, `details.field: "receiptAmount"`, `details.reason: "tooSmall"`;
5. лимиты программы (`maxPerOperation`, `carryOver`, `cooldownMinutes`, `maxPerDay`) — как для `amount`, по посчитанным баллам.

В операции сохраняется `receiptAmount`, поэтому отчёты видят суммы чеков. Счётчик с `earn` по-прежнему принимает и `amount` (например, бонус от кассира).

**Скидка баллами** `spend: { maxPercent }` (1–100). Гость оплачивает баллами часть чека, 1 балл = 1 ₽, но не больше `maxPercent` процентов чека. Это вторая форма `redemption.request`: `{ customerId, programId, counter, amount, receiptAmount, registerId? }` без `rewardId`. Обе формы сразу или неполная скидка — `VALIDATION_FAILED`, `details.field: "rewardId"`. Проверки по порядку:

1. программа активна (как для награды);
2. счётчик есть (`details.field: "counter"`) и у него есть `spend` (`details.field: "counter"`, `details.reason: "noSpendRule"`);
3. `amount ≤ floor(receiptAmount × maxPercent / 10 000)` — иначе `VALIDATION_FAILED`, `details.field: "amount"`, `details.reason: "overMaxPercent"`, `details.allowed` — сколько можно;
4. баланс не меньше `amount` (`INSUFFICIENT_BALANCE`, `details.balance`, `details.cost`);
5. клиент push-ready (`PUSH_REQUIRED`).

Дальше всё как у награды: Redemption `pending`, служебное уведомление (текст: «Скидка 120 ₽ баллами на чек 800 ₽»), подтверждение гостем, Operation `redemption` с `amount = −cost` и `receiptAmount`. У Redemption есть `kind`: `reward` (награда, есть `rewardId`) или `discount` (скидка, есть `receiptAmount`, нет `rewardId`); `cost` — сколько баллов списывается. Одно ожидающее списание на клиента и программу — общее для обеих форм. Баллы за оплаченную часть чека кассир начисляет отдельным `accrual.create`, сервер эти две команды не связывает.

`earn` и `spend` требуют `carryOver: true`, иначе начисления по чекам упирались бы в стоимость самой дорогой награды: `VALIDATION_FAILED`, `details.field: "counters.<счётчик>.carryOver"`.

**Сгорание** `expireAfterDays` (7–730). Весь баланс счётчика сгорает, если он не менялся столько дней (любая операция: начисление, списание, корректировка, перенос карты). Время сгорания — последнее изменение баланса + `expireAfterDays × 24` часа; оно есть в `Customer.balanceExpiresAt`, пока баланс больше 0. В момент сгорания баланс становится 0: сервер пишет Operation `expiry` с `amount = −баланс`, без сотрудника, с `createdAt` = время сгорания. Сервер делает это:

- в любой команде с этим балансом (`accrual.create`, `redemption.request`, подтверждение списания, `operation.adjust`, забор переноса карты) до её собственных проверок: начисление после срока идёт уже с нуля, подтверждение списания после срока получает `INSUFFICIENT_BALANCE`;
- фоновым обходом в течение минуты после срока.

Поэтому чтение может ещё до минуты показывать старый баланс после времени сгорания. Счётчик без `expireAfterDays` не сгорает. Выключение сгорания в программе останавливает его сразу и для старых балансов. Напоминание о сгорании — правило `expiring` (см. «Напоминания»).

## Приглашение друга

Гость приглашает друга личной ссылкой — **Referral link**. Друг получает карту бизнеса сразу, а бонусы оба получают после первой покупки друга, то есть после его первого начисления сотрудником. Решение — [ADR-0012](adr/0012-server-bonuses.md).

**Настройка** — блок `referral` программы:

| Поле | Что значит |
|---|---|
| `counter` | счётчик программы, на который идут оба бонуса |
| `referrerBonus` | бонус пригласившему, 1–100 |
| `friendBonus` | бонус другу, 0–100; `welcome + friendBonus` этого счётчика должно быть меньше самой дешёвой награды |
| `maxPer30Days` | сколько бонусов за приглашения один гость получает за скользящие 30 дней, 1–100 |

Нет блока — приглашения выключены, `PATCH` с `"referral": null` выключает их. Ошибки — `VALIDATION_FAILED` с `details.field: "referral.<поле>"`. Сохранить блок можно на любом тарифе, но ссылки и бонусы работают, только если в действующем тарифе бизнеса есть функция `referrals`. Гость видит блок `referral` программы только тогда.

**Ссылка.** `POST /guest/customers/{customerId}/referral-link` → `{ url, code }`, `url` = `https://nextcupfree.com/invite?code=<code>`. Ссылка постоянная: каждый вызов возвращает тот же код, её можно отправить многим друзьям. Код — не секрет: он только называет пригласившего. Отказы: чужой или неизвестный клиент — `NOT_FOUND`; нет функции `referrals` — `FEATURE_NOT_IN_PLAN`; ни у одной активной программы бизнеса нет `referral` — `VALIDATION_FAILED`, `details.field: "customerId"`, `details.reason: "noReferralProgram"`.

**Друг открывает ссылку.** Приложение вызывает `POST /guest/referrals/accept` `{ code }`. Если у устройства нет cookie, сервер создаёт гостя и устройство, как при первом скане; при отказе они не создаются. Отказ — `VALIDATION_FAILED`, `details.field: "code"`, `details.reason` по порядку:

- `unknown` — кода нет или его клиент удалён;
- `program` — нет функции `referrals` или ни у одной активной программы бизнеса нет `referral`;
- `own` — гость открыл свою же ссылку;
- `customer` — у гостя уже есть карта в этом бизнесе.

Иначе сервер создаёт клиента в бизнесе ссылки (новый Guest marker, без кассы и без приветственных отметок: вместо них друг получит `friendBonus`) и запоминает приглашение. Пока первого начисления нет, у карты друга есть `referral: { status: "pending" }`. Повтор с тем же `Idempotency-Key` даёт тот же ответ.

**Бонусы.** Первое начисление сотрудника (`accrual.create`) новому клиенту в этом бизнесе, в любой программе, завершает приглашение:

- если у программы начисления есть `referral` и в тарифе есть `referrals`, друг получает `friendBonus`, а пригласивший — `referrerBonus`. Это Operation вида `referral` на счётчике `referral.counter`, без сотрудника и без кассы, в той же транзакции, что и начисление. Пригласивший получает служебное уведомление `referral.rewarded` («Ваш друг пришёл: +2»), согласие на рассылки для него не нужно;
- если пригласивший уже получил `maxPer30Days` бонусов за скользящие 30 дней или удалил свои данные, бонус получает только друг, уведомления нет;
- если у программы нет `referral` или в тарифе нет `referrals`, приглашение заканчивается без бонусов.

Следующие начисления приглашение не трогают. Если перенос (`carryOver`) выключен, бонус уменьшается до места, оставшегося до самой дорогой награды, а без места не пишется; начисление сотрудника бонус никогда не отклоняет. Если карты друга при восстановлении объединяются с его более старой картой в этом бизнесе, приглашение заканчивается без бонусов: друг не был новым гостем. Если данные удаляет приглашённый, его незавершённое приглашение заканчивается. Если данные удаляет пригласивший, его ссылка перестаёт работать, а друзья, которые уже приняли её, всё равно получают свой бонус с первым начислением; бонуса пригласившему нет.

## Уровни

**Tier** (уровень) — ступень клиента в программе по его визитам или сумме чеков за последние дни. На уровне каждое начисление сотрудника получает бонус уровня. Решение — [ADR-0012](adr/0012-server-bonuses.md).

**Настройка** — блок `tiers` программы:

| Поле | Что значит |
|---|---|
| `basis` | `visits` — число начислений сотрудников в программе; `receipts` — сумма чеков этих начислений в копейках (нужен счётчик с `earn`) |
| `periodDays` | за сколько последних дней считать, 30–730 |
| `levels` | 1–5 уровней: `id` (`a-z`, `0-9`, `-`), `threshold` (порог: визиты или копейки, строго растёт), `bonusPercent` (бонус уровня, 1–500 %, не убывает), `attrs.public.title` (название для гостя) |

Нет блока — уровней нет, `PATCH` с `"tiers": null` их выключает. Ошибки — `VALIDATION_FAILED`, `details.field: "tiers.<путь>"`, например `tiers.levels.1.threshold`. Сохранить блок можно на любом тарифе; бонусы уровня сервер пишет, а гость видит уровни, только если в тарифе есть функция `tiers`.

**Значение уровня** считается в момент чтения за скользящие `periodDays` дней, включая текущее начисление: `visits` — число Operation `accrual` программы (по любому счётчику), `receipts` — сумма их `receiptAmount`. Уровень — самый высокий, порог которого не больше значения; ниже первого порога уровня нет. Старые визиты выходят из периода, поэтому уровень может и понизиться. У клиента это поле `tiers`: `{ [programId]: { level, value, next? } }`, где `level` — id уровня или `null`, `next` — следующий уровень и его порог. Сотрудники видят его всегда, гость — только с функцией `tiers`.

**Бонус уровня.** После начисления сотрудника, если у клиента есть уровень, сервер пишет Operation `tier` на тот же счётчик, с тем же сотрудником и кассой: `floor(amount × bonusPercent / 100)` (0 — ничего). Начисление, которое подняло уровень, уже получает его бонус. Лимиты начисления и значение уровня бонус не считают. Если перенос выключен, бонус уменьшается до оставшегося места, как бонус за приглашение. Ответ `accrual.create` содержит бонусы в `bonuses`, касса и гость получают по событию `accrual.created` на каждый бонус. Уведомления о новом уровне нет: гость видит его на карте.

## Отзывы владельцу

**Feedback** (отзыв владельцу) — личный отзыв гостя, который видит только владелец бизнеса. Публичный отзыв на картах — это Review link, он не связан с отзывом владельцу.

`POST /guest/customers/{customerId}/feedback` `{ rating, reasons?, text? }` → `201 { id, createdAt }`, на любом тарифе:

- `rating` — 1–5;
- `reasons` — по желанию, причины оценки (**Feedback reason**): `taste` (вкус), `service` (обслуживание), `speed` (скорость), `cleanliness` (чистота), `atmosphere` (атмосфера), `price` (цена). При оценке 4–5 это похвала, при низкой оценке (1–3) — жалоба. Неизвестная или повторная причина — `VALIDATION_FAILED`, `details.field: "reasons.<i>"`;
- `text` — по желанию, сервер обрезает пробелы по краям, не больше 1000 символов; переносы строк можно, другие управляющие символы — `VALIDATION_FAILED`, `details.field: "text"`;
- чужой, неизвестный или удалённый клиент — `NOT_FOUND`;
- не больше одного отзыва от клиента за скользящие 24 часа — `LIMIT_EXCEEDED`, `details.limit: "feedback"`, `details.retryAfterSeconds`.

Отзыв — сущность ядра `feedback`. Её видит только Owner (кассиру — `FORBIDDEN`), список идёт от новых к старым, фильтры — `readAt` и `resolvedAt` (`exists`), `rating`, `locationId`, `staffId`, `customerId`, `createdAt`.

| Поле | Что значит |
|---|---|
| `customerId`, `rating`, `text?`, `createdAt` | кто, какая оценка, комментарий, когда |
| `reasons?` | причины оценки в порядке списка выше; нет, если гость их не выбрал |
| `locationId?` | точка последнего скана клиента |
| `staffId?` | сотрудник последнего начисления (`accrual`) этому клиенту за 24 часа до отзыва, с учётом объединённых карт; нет, если такого начисления не было. Записывается один раз и не пересчитывается, остаётся и после удаления кассира |
| `readAt?` | когда владелец впервые прочитал отзыв |
| `resolvedAt?` | когда владелец отметил отзыв разобранным (**Resolved feedback**); нет, пока отзыв открыт |
| `note?` | заметка владельца для себя, 1–1000 символов |

`PATCH /entities/feedback/{id}` принимает хотя бы одно поле, пустое изменение — `VALIDATION_FAILED`:

- `"read": true` один раз ставит `readAt` (повтор оставляет первое время);
- `"resolved": true` один раз ставит `resolvedAt`, а если отзыв не прочитан, то и `readAt`; `"resolved": false` убирает `resolvedAt`;
- `"note"` заменяет заметку (правила текста те же, что у `text`, но пустая — ошибка `note`), `null` удаляет её.

`DELETE` удаляет отзыв. Создать или изменить отзыв по-другому нельзя. Кассира, отметку о разборе и заметку гость не видит. Гость свои отзывы не читает. После объединения карт отзыв показывает действующего клиента, а при удалении данных гостя его отзывы удаляются: в тексте могут быть личные данные.

Статистика отзывов строится языком отчётов по наборам `feedback` и `feedbackReasons`, отдельных запросов для неё нет ([ADR-0018](adr/0018-feedback-statistics.md)).

### Письмо о низкой оценке

Низкая оценка (**Low rating**) — 1–3. О ней сервер пишет на email каждому действующему Owner, у которого есть email и включена настройка `lowRatingEmails` (по умолчанию включена). Язык письма — `locale` получателя.

- Бизнес получает не больше одного письма за скользящий час. О первой низкой оценке письмо уходит сразу, следующие за этот час собираются в одно письмо, когда час пройдёт.
- Отзывы, которые владелец успел прочитать или удалить, в письмо не попадают; если других нет, письма нет.
- В письме — оценка, точка и причины (если отзывов несколько — их число) и ссылка на список отзывов в админке. Текста гостя в письме нет: это могут быть личные данные.

Настройку меняет только сам владелец: `PATCH /entities/staff/{свой id}` `{ "lowRatingEmails": false }`. Отказы — те же и в том же порядке, что у `locale` (см. «Языки»): кассиру и для чужой записи — `FORBIDDEN`.

## Письмо недели

**Weekly email** — письмо владельцу раз в неделю: три числа за прошедшую неделю и не больше одного совета (**Advice**) ([ADR-0021](adr/0021-weekly-email.md)). Его получает каждый действующий Owner, у которого есть email и включена настройка `weeklyEmails` (по умолчанию включена), на любом тарифе. Язык письма — `locale` получателя.

**Когда.** Неделя — с понедельника 00:00 до следующего понедельника 00:00 в часовом поясе бизнеса: это `timezone` самой ранней действующей точки, у которой он задан, иначе `Europe/Moscow`. Письмо о прошедшей неделе уходит в понедельник с 9:00 того же пояса, одно на неделю. Если сервер не смог отправить его за 48 часов после этого, письма за неделю нет. Неудачная отправка не повторяется. За неделю без визитов письма тоже нет.

**Числа** (поле `weekly` тестовых писем):

| Поле | Что это |
|---|---|
| `weekStart` | понедельник этой недели, `YYYY-MM-DD` |
| `visits` | сканы за неделю |
| `previousVisits` | сканы за неделю до неё; поля нет, если бизнес создан позже её начала |
| `newCustomers` | действующие клиенты, созданные за неделю |
| `cameBack` | сколько гостей вернулось; поле есть, если за эту неделю или за 7 дней до неё ушла хотя бы одна рассылка или напоминание |
| `receipts` | чеки вернувшихся гостей в копейках; поле есть, если сумма больше нуля |
| `rewards` | подтверждённые за неделю списания; поле есть, когда нет `cameBack` |
| `advice` | совет, если он есть |

**«Вернулся»** — первый скан гостя не позже чем через 7 дней после сообщения и до следующего сообщения этому гостю, если за 14 дней до сообщения сканов не было. `reminder.winBack` всегда считается отправленным такому гостю. На неделю приходится визит, поэтому сообщение могло уйти и раньше неё. Чеки — `receiptAmount` начислений этого гостя за местный день визита. Каждый гость и каждый чек считаются один раз.

**Совет** — первый подходящий из списка, в этом порядке. Совет пропускается, если такой же был в письме за одну из трёх предыдущих недель. «Действующая программа» — программа с `active: true`.

| `advice.kind` | Условие | Поля |
|---|---|---|
| `winBack` | в тарифе есть `reminders`; есть действующая программа, и ни в одной не включено напоминание `winBack`; не меньше 10 Push-ready клиентов к концу недели не сканировали код от 30 до 60 дней (ровно 60 уже не подходит). Клиенты, которых не было дольше, не считаются: их повод для напоминания с `afterDays: 30` уже устарел (см. «Напоминания») | `guests` — сколько таких клиентов |
| `happyHours` | в тарифе есть `happyHours`, есть действующая программа; за последние 8 недель не меньше 100 сканов; среди рабочих дней недели (сканы были не меньше чем в 4 из 8 недель), которых не меньше трёх, у самого тихого среднее число сканов меньше 60% среднего остальных; ни одно окно счастливых часов действующих программ не попадает на этот день. Среднее дня считается по датам, когда сканы были, среднее остальных — среднее их средних; при равенстве тихим считается более ранний день недели | `weekday` — 1–7, понедельник — 1 |
| `askForPush` | за последние 4 недели не меньше 20 новых действующих клиентов, и меньше 30% из них Push-ready | — |

**Отписка.** В письме есть ссылка `/unsubscribe?token=…` на админку и заголовки `List-Unsubscribe` и `List-Unsubscribe-Post` (RFC 8058) с адресом `POST /weekly-email/unsubscribe?token=…`. Токен свой у каждого владельца, одинаковый во всех его письмах и без срока; он умеет только выключать это письмо. Запрос не требует входа, `Origin` и `Idempotency-Key`, тело не читается, ответ — `204`, и повтор тоже `204`. Неизвестный токен — `NOT_FOUND`. `GET` на этот адрес ничего не меняет.

Включить письма снова или выключить их может и сам владелец: `PATCH /entities/staff/{свой id}` `{ "weeklyEmails": true }`. Отказы те же, что у `lowRatingEmails`.

## Опросы

**Survey** (опрос) — несколько вопросов владельца гостям бизнеса. Ответы видит только владелец. Опросы — функция тарифа `surveys` ([ADR-0014](adr/0014-surveys.md)).

**Опрос** — сущность ядра `survey`, её создаёт и видит только Owner:

- `title` — 1–80 символов;
- `questions` — 1–5 вопросов `{ id, kind, text, options?, required }`. `id` — `^[a-z0-9-]{1,32}$`, уникален в опросе. `kind`: `rating` (оценка 1–5), `single` (один вариант), `multi` (несколько вариантов), `text` (свободный текст). `text` вопроса — 1–200 символов. `options` — 2–6 вариантов по 1–60 символов, нужны для `single` и `multi` и запрещены для остальных (`details.field: "questions.<i>.options"`). `required` по умолчанию `true`;
- `showAfterAccrual` (по умолчанию `true`) — приложение гостя предлагает опрос сразу после начисления;
- `reward?` — награда за опрос `{ programId, counter, amount }`: `amount` 1–1000 единиц на счётчик `counter` активной программы `programId` этого бизнеса (`details.field: "reward.programId"` или `"reward.counter"`);
- `status` — `draft` → `active` → `closed`, других переходов нет (`VALIDATION_FAILED`, `details.field: "status"`). Только черновик можно менять (`title`, `questions`, `reward`; иначе `details.reason: "notDraft"`), `showAfterAccrual` меняется в любом статусе. Активным может быть один опрос бизнеса: второй — `VALIDATION_FAILED`, `details.field: "status"`, `details.reason: "anotherActive"`. Создать и запустить опрос можно только с функцией `surveys` (`FEATURE_NOT_IN_PLAN` проверяется первым);
- `responses` — сколько ответов сохранено, `activatedAt?`, `closedAt?`.

Удалить можно черновик или закрытый опрос, вместе с ответами; активный — `VALIDATION_FAILED`, `details.field: "status"`. Список опросов идёт от новых к старым, фильтры — `status`, `createdAt`. После перехода на бесплатный тариф опрос пропадает у гостей, но владелец по-прежнему читает его и результаты.

### Пример опроса

```json
{
  "title": "Как вам у нас?",
  "questions": [
    { "id": "taste", "kind": "rating", "text": "Оцените вкус кофе" },
    { "id": "drink", "kind": "single", "text": "Что берёте чаще?", "options": ["Капучино", "Латте", "Американо"] },
    { "id": "more", "kind": "text", "text": "Что добавить в меню?", "required": false }
  ],
  "showAfterAccrual": true,
  "reward": { "programId": "prg_01J…", "counter": "stamps", "amount": 1 }
}
```

**Гость** видит активный опрос на карте (`GuestCard.survey`: `id`, `title`, `questions`, `showAfterAccrual`, `reward?`), пока в тарифе есть `surveys` и этот клиент на опрос не ответил.

`POST /guest/customers/{customerId}/survey-responses` `{ surveyId, answers }` → `201 { id, reward?, createdAt }`. Ответ на вопрос — `{ questionId, … }` ровно с одним значением по виду вопроса: `rating` (1–5), `choice` (номер варианта с нуля), `choices` (номера вариантов без повторов, хотя бы один), `text` (сервер обрезает пробелы по краям, не больше 1000 символов, переносы строк можно, другие управляющие символы нельзя). Вопрос без ответа не передаётся, пустой `text` — тоже нет ответа. Отказы по порядку:

1. чужой, неизвестный или удалённый клиент, опрос другого бизнеса — `NOT_FOUND`;
2. в тарифе нет `surveys` — `FEATURE_NOT_IN_PLAN`;
3. опрос не `active` — `VALIDATION_FAILED`, `details.field: "surveyId"`, `details.reason: "notActive"`;
4. клиент уже ответил — `VALIDATION_FAILED`, `details.field: "surveyId"`, `details.reason: "answered"`;
5. неверный ответ — `VALIDATION_FAILED`, `details.field: "answers.<i>.<поле>"` (неизвестный или повторный `questionId`, значение не того вида, оценка вне 1–5, номер варианта вне списка, повторные `choices`, слишком длинный текст); обязательный вопрос без ответа — `details.field: "answers"`, `details.reason: "required"`, `details.questionId`.

Один клиент отвечает на опрос один раз. Запросы ограничены по устройству (`RATE_LIMITED`).

**Награда за опрос.** Если у опроса есть `reward`, ответ получает ожидающую награду (`rewardStatus: "pending"`, у гостя — `GuestCard.surveyReward`). Следующее начисление сотрудника этому клиенту в программе `reward.programId` записывает операцию `survey` на `amount` единиц счётчика `reward.counter` и закрывает награду (`given`), если в тарифе ещё есть `surveys`. Срока у ожидающей награды нет. Как и другие бонусы сервера ([ADR-0012](adr/0012-server-bonuses.md)), награда урезается при выключенном `carryOver`; если не записано ни одной единицы, награда ждёт следующего начисления.

**Ответы** — сущность `survey-response` (`surveyId`, `customerId`, `answers`, `rewardStatus?`). Её видит только Owner, только читает и удаляет. Список идёт от новых к старым, фильтры — `surveyId`, `customerId`, `createdAt`. После объединения карт ответ показывает действующего клиента; если оба клиента ответили на один опрос, остаётся ответ действующего клиента, а ожидающая награда переходит к нему, только если у него своей нет. При удалении данных гостя его ответы удаляются.

**Результаты.** `GET /surveys/{surveyId}/results` (Owner, на любом тарифе) → `{ surveyId, responses, questions: [{ questionId, kind, answered, average?, counts? }] }`: для `rating` — средняя оценка (точное среднее без округления, число двойной точности, например `4.333333333333333`) и пять чисел для оценок 1–5, для `single` и `multi` — число ответов на каждый вариант, для `text` — только `answered`. Тексты ответов читаются списком `survey-response` с фильтром `surveyId`.

**Приглашение пройти опрос** — обычная рассылка с `surveyId` (см. «Рассылки»): согласие, квоты и тихие часы те же, вид уведомления — `broadcast`, в нём есть `surveyId`. Ответившие на опрос в получатели не попадают. Нажатие открывает карту с опросом.

## Партнёры

**Partnership** (партнёрство) — договорённость двух бизнесов показывать гостям предложения друг друга. **Partner** (партнёр) — другой бизнес партнёрства. Гость бизнеса A видит на карте предложение партнёра B и сам, своим нажатием, получает карту в B. Данные гостей между бизнесами не передаются, каждая сторона видит только счётчики. Партнёрства есть на любом тарифе, их число ограничивает квота `partners.max`. Решение — [ADR-0015](adr/0015-partners.md).

**Ссылка-приглашение.** `POST /commands/partnerInvite.create` (без тела, только Owner) → `{ url, token, expiresAt }`, `url` = `https://admin.nextcupfree.com/partners/accept?token=<token>` — **Partner invite** (ссылка-приглашение партнёра). Владелец сам передаёт её владельцу другого бизнеса: каталога бизнесов и поиска нет. Ссылка действует 7 дней и один раз. У бизнеса одна открытая ссылка: новая заменяет прежнюю, и прежняя перестаёт работать. Квота здесь не проверяется — только при принятии. **Повтор** с тем же `Idempotency-Key` возвращает то же приглашение с тем же `expiresAt`, но токен (и `url`) может быть новым: сервер хранит токены только в виде хеша. Прежний токен после этого не действует, рабочая ссылка всегда одна (как у Install link). Если приглашение уже принято, истекло или заменено другим, повтор выдаёт новое приглашение на 7 дней.

Владелец другого бизнеса открывает ссылку в админке. `GET /partner-invites/{token}` (любой Owner) → `{ business, expiresAt }`: публичный профиль пригласившего бизнеса, чтобы владелец видел, с кем заключает партнёрство. Неизвестная, истёкшая, использованная или заменённая ссылка — `NOT_FOUND`. Просмотр ссылку не тратит.

**Принять.** `POST /commands/partnerInvite.accept` `{ token }` (только Owner) → партнёрство со стороны принявшего (`partner`). Отказы по порядку:

1. ссылка неизвестна, истекла, использована или заменена — `VALIDATION_FAILED`, `details.field: "token"`, `details.reason: "unknown"`;
2. ссылка своего бизнеса — `details.reason: "own"`;
3. бизнесы уже партнёры — `details.reason: "exists"`;
4. у принимающего бизнеса уже `partners.max` партнёрств — `QUOTA_EXCEEDED`, `details.quota: "partners.max"`, `details.limit`;
5. у пригласившего бизнеса уже `partners.max` партнёрств — `QUOTA_EXCEEDED`, `details.quota: "partners.max"`, `details.side: "partner"`, без `limit`: тариф партнёра не раскрывается.

После отказа ссылка остаётся открытой. Сервер блокирует оба бизнеса в порядке их id, поэтому два одновременных принятия не превысят квоту и не создадут два партнёрства одной пары. Повтор с тем же `Idempotency-Key` возвращает тот же ответ.

**Партнёрство** — сущность ядра `partner`, её видит только Owner (кассиру — `FORBIDDEN`). Это одна запись на два бизнеса: каждый видит её со своей стороны, с одним и тем же `id`.

| Поле | Что значит |
|---|---|
| `business` | публичный профиль партнёра (`PublicBusiness`) |
| `myOffer?` | предложение моего бизнеса гостям партнёра |
| `theirOffer?` | предложение партнёра моим гостям: текст, адрес и размер бонуса, без id программы партнёра |
| `stats.joined` | сколько гостей пришло ко мне через это партнёрство: получили карту по предложению |
| `stats.firstPurchases` | сколько из них уже купили у меня хотя бы раз (первое начисление сотрудника), с бонусом или без |
| `sent` | сколько моих гостей получили карту у партнёра — только число |
| `createdAt` | когда партнёрство началось |

Создать партнёрство через CRUD нельзя — только принятием ссылки. Список идёт от старых к новым, фильтр — `createdAt`, attrs у партнёрства нет.

**Partner offer** (предложение партнёра) — что мой бизнес предлагает гостям партнёра. `PATCH /entities/partner/{id}` `{ "myOffer": {…} }` заменяет предложение моего бизнеса целиком, `{ "myOffer": null }` убирает его. Предложение партнёра и счётчики через CRUD не меняются.

- `text` — 1–140 символов;
- `address?` — 1–120 символов, например адрес точки;
- `bonus?` — бонус от партнёра `{ programId, counter, amount }`: `amount` 1–1000 единиц на счётчик `counter` активной программы `programId` моего бизнеса (`details.field: "myOffer.bonus.programId"` или `"myOffer.bonus.counter"`); нет поля или `null` — без бонуса. Как у бонуса другу ([ADR-0012](adr/0012-server-bonuses.md)), `welcome` этого счётчика плюс `amount` должно быть меньше самой дешёвой награды счётчика, иначе `VALIDATION_FAILED`, `details.field: "myOffer.bonus.amount"`, `details.reason: "tooLarge"`. Если программа бонуса потом перестала быть активной, предложение показывается и работает без бонуса: гость не видит `bonus`, у партнёра в `theirOffer` тоже нет `bonus`, новый клиент получает карту без ожидающего бонуса. В своём `myOffer` владелец по-прежнему видит бонус таким, каким его сохранил.

Сервер обрезает пробелы по краям `text` и `address`. Любой управляющий символ (U+0000–U+001F, U+007F), в том числе перенос строки и табуляция, или значение, пустое после обрезки, — `VALIDATION_FAILED`, `details.field: "myOffer.text"` или `"myOffer.address"`.

### Пример предложения партнёра

```json
{
  "text": "Пекарня через дорогу: +2 отметки с первой покупкой",
  "address": "ул. Ленина, 5",
  "bonus": { "programId": "prg_01J…", "counter": "stamps", "amount": 2 }
}
```

**Гость** видит на карте бизнеса A блок «Партнёры» — `GuestCard.partnerOffers`: предложения партнёров A в порядке начала партнёрств, на любом тарифе. Каждое — `{ partnerId, business, text, address?, bonus?: { amount, counter }, hasCard }`, где `business` — публичный профиль партнёра B, а `hasCard` — у гостя уже есть карта в B. Партнёры без предложения в список не попадают; если предложений нет, поля нет или список пуст. Гость может скрыть блок на своём устройстве: это настройка приложения, сервер о ней не знает.

**Получить карту.** `POST /guest/partner-offers/{partnerId}/join` `{ customerId }` → `{ businessId, cards }`, где `customerId` — клиент гостя в A, `businessId` — бизнес B. Отказы по порядку:

1. превышен предел запросов с IP-адреса — `RATE_LIMITED`, как у принятия приглашения друга; он проверяется раньше клиента и партнёрства, и запрос считается, даже если дальше получит отказ;
2. чужой, неизвестный или удалённый клиент — `NOT_FOUND`;
3. партнёрства нет, оно закончилось, A в нём не участвует или у B нет предложения — `VALIDATION_FAILED`, `details.field: "partnerId"`, `details.reason: "unknown"`.

Если у гостя нет карты в B, сервер создаёт клиента в B: новый Guest marker, без кассы, с приветственными отметками по правилу первого скана ([ADR-0009](adr/0009-welcome-stamps.md)) во всех активных программах B. Если в предложении B есть бонус, у нового клиента появляется ожидающий бонус от партнёра — копия `bonus` на момент перехода. Первое начисление сотрудника такому клиенту (в любой программе, с бонусом или без) партнёрство считает первой покупкой — `stats.firstPurchases` у B, если партнёрство ещё есть. Партнёрство считает переход: `stats.joined` у B и `sent` у A. Если карта в B уже есть, ничего не создаётся и счётчики не меняются, а ответ тот же: приложение просто открывает карту. Повтор с тем же `Idempotency-Key` возвращает тот же ответ.

**Partner bonus** (бонус от партнёра). Первое начисление сотрудника этому клиенту в программе `bonus.programId` записывает операцию `partner` на `amount` единиц счётчика `bonus.counter`, с тем же сотрудником и кассой, и закрывает бонус. Бонус даётся один раз, функции тарифа для него нет. Как и другие бонусы сервера ([ADR-0012](adr/0012-server-bonuses.md)), он не входит в лимиты кассы и значение уровня, а при выключенном `carryOver` уменьшается до оставшегося места; бонус закрывается этим начислением, даже если места не осталось. Порядок бонусов в начислении: уровень, счастливые часы, день рождения, приглашение друга, партнёр, опрос. Если при восстановлении две карты гостя в B объединяются, у объединённой карты остаётся только партнёрское состояние более старой карты (по `createdAt`): её ожидающий бонус и отметка, что клиент пришёл через партнёрство (по ней считается первая покупка), — какая бы из двух карт ни осталась. Ожидающий бонус более новой карты заканчивается без операции: гость не был новым (как с приглашением друга). При удалении данных гостя бонус удаляется вместе с клиентом, а счётчики партнёрства остаются: личных данных в них нет.

**Что переходит между бизнесами** ([ADR-0015](adr/0015-partners.md)): только публичный профиль бизнеса (название, логотип с брендированием, область `public` attrs) и текст, адрес и размер бонуса предложения. Id клиентов и гостей, события, сканы и операции другого бизнеса не попадают ни в `partner`, ни в `partnerOffers`, ни в события, ни в отчёты. Клиент в B никак не связан с клиентом в A. Ни один владелец не может узнать, кто от кого пришёл, — только счётчики.

**Конец партнёрства.** `DELETE /entities/partner/{id}` (Owner любой из сторон) заканчивает партнёрство для обоих: оба предложения пропадают с карт гостей, переход по ним — `unknown`. Ожидающие бонусы остаются у клиентов и выдаются с первой покупкой, но партнёрство их больше не считает. Новое партнёрство той же пары — снова через ссылку-приглашение, счётчики начинаются с нуля.

**Тариф.** Квота `partners.max` — сколько партнёрств у бизнеса: 2 на бесплатном тарифе, 10 на платном и пробном. После понижения тарифа партнёрства сверх квоты продолжают работать (предложения видны, переходы и бонусы есть), новые ссылки не принимаются, пока партнёрств не станет меньше квоты.

## Счастливые часы

**Happy hours** (счастливые часы) — окна расписания, в которые каждое начисление сотрудника получает бонус счастливых часов. Решение — [ADR-0013](adr/0013-happy-hours-birthday.md).

**Настройка** — блок `happyHours` программы: `windows` — 1–10 окон, у каждого:

| Поле | Что значит |
|---|---|
| `days` | дни недели ISO: 1 — понедельник … 7 — воскресенье; без повторов |
| `from` | начало, `ЧЧ:ММ` по местному времени, включительно |
| `to` | конец, `ЧЧ:ММ` или `24:00`, не включительно; `from` < `to`, окно не переходит через полночь — ночное окно делится на два |
| `bonusPercent` | бонус, 1–500 % от начисления |

Нет блока — счастливых часов нет, `PATCH` с `"happyHours": null` их выключает. Ошибки — `VALIDATION_FAILED`, `details.field: "happyHours.windows.<номер>.<поле>"`. Сохранить блок можно на любом тарифе; бонусы сервер пишет, а гость видит расписание, только если в тарифе есть функция `happyHours`.

**Местное время** начисления — по часовому поясу точки кассы; начисление без кассы — по точке последнего скана клиента; без часового пояса — `Europe/Moscow`. Окно подходит, если день недели входит в `days` и `from` ≤ время < `to`. Если подходит несколько окон, действует самый большой `bonusPercent`, окна между собой не складываются.

**Бонус.** После начисления сотрудника в окне сервер пишет Operation `happyHour` на тот же счётчик, с тем же сотрудником и кассой: `floor(amount × bonusPercent / 100)` (0 — ничего). Бонус уровня и бонус счастливых часов складываются: оба считаются от начисления сотрудника. Лимиты начисления и значение уровня бонус не считают; без переноса он уменьшается до оставшегося места, как другие бонусы сервера. Бонус есть в `bonuses` ответа и в событиях `accrual.created`.

**Гость** видит блок `happyHours` программы с полем `timeZone` — часовым поясом точки своего последнего скана в этом бизнесе (без него — `Europe/Moscow`). По нему приложение показывает «Сейчас счастливые часы».

## День рождения

**Birthday** (день рождения) — день и месяц рождения гостя, без года. Гость указывает его в карте бизнеса и получает подарок с покупкой в дни вокруг дня рождения: начисление (**Birthday bonus**) или скидку (**Birthday discount**). Это персональные данные (152-ФЗ): сервер хранит их только с согласием гостя, сотрудники саму дату не видят. Решения — [ADR-0013](adr/0013-happy-hours-birthday.md) и [ADR-0017](adr/0017-guest-name-birthday-discount.md).

**Настройка** — блок `birthday` программы:

| Поле | Что значит |
|---|---|
| `windowDays` | окно: сколько дней до и после дня рождения действует подарок, 0–14; 0 — только в сам день |
| `counter` + `amount` | подарок — фиксированное число единиц (1–10 000) на счётчике `counter` |
| `percent` | подарок — процент от начисления (1–500), на счётчик начисления |
| `discountPercent` | подарок — скидка на покупку в процентах (1–100), её делает кассир |
| `text` | текст владельца о подарке, 1–140 символов: его видят гость и кассир, он есть в поздравлении |
| `greeting` | слать ли поздравление в начале окна, по умолчанию `true` |

Можно указать не больше одного из `amount`, `percent` и `discountPercent`, и нужно хотя бы одно из них или `text`; иначе — `details.field: "birthday.amount"`. `amount` без счётчика программы или `counter` без `amount` — `details.field: "birthday.counter"`. Сервер убирает у `text` пробелы по краям; пустой текст — `details.field: "birthday.text"`. Нет блока — подарка нет, `PATCH` с `"birthday": null` его выключает. Сохранить блок можно на любом тарифе; дату, подарок и поздравление гость получает, только если в тарифе есть функция `birthday`. Гость видит блок без `greeting`.

**Гость указывает дату.** `PUT /guest/customers/{customerId}/birthday` `{ month, day, consent: { textVersion } }` → `{ month, day, setAt, changeableAt }`. Отказы по порядку:

- чужой, неизвестный или удалённый клиент — `NOT_FOUND`;
- нет функции `birthday` — `FEATURE_NOT_IN_PLAN`;
- ни у одной активной программы бизнеса нет `birthday` — `VALIDATION_FAILED`, `details.field: "customerId"`, `details.reason: "noBirthdayProgram"`;
- такой даты нет (31 апреля, месяц 13) — `VALIDATION_FAILED`, `details.field: "month"` или `"day"`; 29 февраля можно;
- нет согласия — `VALIDATION_FAILED`, `details.field: "consent"`;
- другая дата, а с прошлого изменения (`setAt`) не прошло 365 дней — `LIMIT_EXCEEDED`, `details.limit: "birthday"`, `details.retryAfterSeconds`.

Та же дата ещё раз ничего не меняет. Новая дата ставит `setAt` — сейчас, `changeableAt` — через 365 дней. `DELETE /guest/customers/{customerId}/birthday` удаляет день, месяц и согласие на любом тарифе; время `setAt` остаётся без даты, поэтому удалить и сразу указать другую дату нельзя. Сервер хранит версию текста согласия и время согласия.

**Окно.** День рождения в году — указанный день; 29 февраля в невисокосный год — 28 февраля. Местная дата (как у счастливых часов) в окне, если до дня рождения этого, прошлого или следующего года не больше `windowDays` дней. Начало окна — день рождения минус `windowDays`, местная полночь.

**Статус подарка** в программе:

| Статус | Когда |
|---|---|
| `available` | дата в окне, указана не позже чем за 30 дней до начала окна, начисления-подарка в этом окне ещё не было |
| `given` | подарок — начисление, и в этом окне уже есть Operation `birthday` этой программы |
| `early` | дата в окне, но указана меньше чем за 30 дней до начала окна — подарок будет в следующем году |

Вне окна или без даты статуса нет. У клиента это поле `birthdayBonus: { [programId]: статус }`, только с функцией `birthday`. Сотрудники видят только `available` и `given` — кассир показывает «🎂 подарок ко дню рождения»; гость видит и `early`. Саму дату получает только гость: в карте гостя — поле `birthday` `{ month, day, setAt, changeableAt }`. В отчётах и сегментах дня рождения нет.

**Подарок-начисление.** Начисление сотрудника в программе со статусом `available` получает Operation `birthday` с тем же сотрудником и кассой: `amount` на счётчик `counter` или `floor(amount начисления × percent / 100)` на счётчик начисления. Если вышел 0, подарка нет и статус остаётся `available`. Лимиты начисления и значение уровня подарок не считают; без переноса он уменьшается до оставшегося места, как другие бонусы сервера.

**Скидка и подарок-текст.** Сервер ничего не пишет: он не знает цен и не считает, сколько раз подарок дали. Скидка действует на каждую покупку в окне, статус остаётся `available` до конца окна, её делает кассир. В программе «по чеку» кассир вводит сумму уже со скидкой. Если владелец меняет начисление на скидку внутри окна, статус `given` становится `available`.

**Поздравление** — напоминание `reminder.birthday` («С днём рождения! Приходите за подарком: +2 отметки»). В нём назван подарок (начисление или скидка), а после него идёт `text`; если подарок — только текст, то один `text`. Повод — начало окна по точке последнего скана; повод свежий до конца окна. Сервер ставит поздравление, только если у программы `greeting` не `false`, в тарифе есть `birthday` и статус был бы `available`. Если `birthday` есть у нескольких программ, гость получает одно поздравление на день рождения (по самому раннему окну). Поздравление — реклама: действуют все правила напоминаний (Marketing consent и подписка, 24 часа, `broadcasts.perCustomerPerWeek`, тихие часы, повторная проверка перед доставкой). Функция `reminders` для него не нужна.

**Восстановление и удаление.** При объединении карт остаётся дата той карты, которая остаётся; если у неё даты нет, переходит дата объединяемой карты вместе с её `setAt` и согласием. При удалении данных гостя дата удаляется вместе с клиентом.

## Вход через провайдеров

Гость привязывает к своим картам кабинет провайдера (Telegram, Яндекс ID, VK ID, Google или Apple) и восстанавливает по нему карты на новом телефоне. Сотрудник входит в админку через провайдера, привязывает провайдеров в аккаунте и может зарегистрировать бизнес. Решение — [ADR-0010](adr/0010-social-sign-in.md), возврат через сервер — [ADR-0011](adr/0011-provider-form-return.md).

| Провайдер | `id` | Email провайдера |
|---|---|---|
| Telegram | `telegram` | не сообщает |
| Яндекс ID | `yandex` | сообщает подтверждённый |
| VK ID | `vk` | не сообщает |
| Google | `google` | сообщает; подтверждённым считается, только если Google его подтвердил |
| Apple | `apple` | сообщает подтверждённый, в том числе скрытый адрес Apple (`…@privaterelay.appleid.com`), который пересылает письма на настоящий |

**Какие провайдеры включены, решает сервер.** Каждый провайдер включается своими ключами в настройках сервера; список включённых сервер отдаёт в `GET /meta` (`socialProviders`). Приложения показывают кнопки только известных им провайдеров из этого списка, порядок кнопок зависит от языка интерфейса. Выключенный провайдер на всех операциях отвечает `NOT_FOUND`.

**Как проходит вход.**

1. Приложение вызывает `…/start`. Сервер создаёт одноразовое состояние входа (10 минут) и отвечает адресом страницы провайдера `authorizeUrl`. Вместе с ответом сервер ставит cookie `ncf_social` (HttpOnly, Secure, SameSite=Lax, 10 минут): завершить вход можно только в том же браузере.
2. Браузер уходит к провайдеру, человек входит там, провайдер возвращает браузер в приложение по пути `/social/<provider>` (см. таблицы ссылок выше) с параметрами в адресе (`state`, код провайдера и другие).

   Провайдер, который отвечает формой (Apple присылает email только так), возвращает браузер не в приложение, а запросом `POST /social/<provider>/return/<app>` на сервер (`app` — `guest` для клиентского приложения, `staff` для админки; `GET` тоже принимается). Сервер оставляет только `state`, `code` и `error`, отбрасывает остальные поля формы (имя человека и другие) и отвечает `303` на `/social/<provider>` того приложения с этими параметрами в адресе; дальше всё как обычно. Адрес приложения сервер берёт из своих настроек, а не из запроса. Этот запрос ничего не меняет: не читает и не ставит cookie, не забирает состояние, поэтому принимается с любым `Origin` (форма приходит со страницы провайдера). Другой провайдер, неизвестный провайдер или `app` — `NOT_FOUND`; поле длиннее 4096 символов или тело больше 16 КБ — `VALIDATION_FAILED`.
3. Приложение передаёт `state` и все остальные параметры строками в `…/complete`. Сервер забирает состояние (один раз, даже если дальше откажет; кроме недоступности провайдера), проверяет параметры у провайдера (обменивает код) и отвечает. Успешный ответ стирает cookie `ncf_social`.

**Что хранит сервер.** Только хеш идентификатора человека у провайдера и время привязки. Имя, фото, логин и email провайдера не хранятся; email провайдера используется один раз — при регистрации бизнеса. Один кабинет провайдера привязан не больше чем к одному гостю и не больше чем к одному сотруднику; у гостя и у сотрудника не больше одного кабинета каждого провайдера.

**Гость: «Привязать кабинет».** Одна кнопка и привязывает, и восстанавливает:

| Устройство | Кабинет провайдера | Результат |
|---|---|---|
| гость G | привязан к G | `linked`, ничего не меняется |
| гость G | привязан к гостю H | `joined`: устройство становится устройством H, клиенты G объединяются с клиентами H по бизнесам (как при восстановлении по passkey) |
| нет | привязан к H | `joined`: новое устройство гостя H, cookie `ncf_device` |
| гость G | не привязан, у G нет кабинета этого провайдера | `linked`: кабинет привязан к G |
| гость G | не привязан, у G уже есть другой кабинет этого провайдера | `VALIDATION_FAILED`, `provider`, `alreadyLinked` |
| нет | не привязан | `VALIDATION_FAILED`, `provider`, `notLinked` |

Если состояние создано на устройстве, завершить вход нужно с тем же устройством. `returnTo` — путь клиентского приложения, куда вернуться после входа (только путь этого приложения). `GET /guest/recovery` показывает привязанные кабинеты в `social`; удаление данных гостя удаляет и их; при объединении гостей кабинеты переходят к оставшемуся гостю, а если у обоих есть кабинет одного провайдера, остаётся кабинет оставшегося гостя.

**Сотрудник.** `intent` в `…/start`:

| `intent` | Условия | Результат |
|---|---|---|
| `signIn` | кабинет привязан к действующему сотруднику | `signedIn`, cookie `ncf_staff` |
| `signIn` | кабинет не привязан или привязан к архивному сотруднику | `VALIDATION_FAILED`, `provider`, `notLinked` |
| `link` | в сессии; кабинет свободен или уже привязан к этому сотруднику | `linked`, в ответе `identities` |
| `link` | кабинет привязан к другому сотруднику | `linkedElsewhere` |
| `link` | у сотрудника уже есть другой кабинет этого провайдера | `alreadyLinked` |
| `signUp` | кабинет привязан к любому сотруднику | `linkedElsewhere` |
| `signUp` | провайдер подтвердил email, другой email не введён (или совпадает), адрес свободен | `signedIn`: новый бизнес с бесплатным тарифом, владелец, кабинет привязан |
| `signUp` | email провайдера уже принадлежит сотруднику | `VALIDATION_FAILED`, `email`, `taken` |
| `signUp` | введён другой email, или провайдер не дал подтверждённый email | `checkEmail`: на введённый адрес уходит обычное письмо регистрации; переход по ссылке создаёт бизнес и привязывает кабинет |
| `signUp` | провайдер не дал подтверждённый email и email не введён | `VALIDATION_FAILED`, `email`, `required` |

`signUp` требует `businessName`; Telegram и VK ID не сообщают подтверждённый email, поэтому для них `email` обязателен уже в `…/start` (`email`, `required`). `link` требует сессию сотрудника, и завершить его должен тот же сотрудник. Приглашения сотрудников по-прежнему только по email.

**Отказы `…/complete`** (`VALIDATION_FAILED`, в `details` — `field` и `reason`): `state` `invalid` — состояние неизвестно, истекло, уже использовано, или его завершают в другом браузере, на другом устройстве, другим сотрудником; `params` `providerRejected` — провайдер не подтвердил вход (неверный или использованный код, неверная подпись ответа провайдера); остальные — в таблицах выше. Если провайдер недоступен — `INTERNAL`; состояние при этом не тратится, и запрос можно повторить с тем же `Idempotency-Key`. Повтор после успешного ответа возвращает сохранённый ответ.

## Языки

Приложения и тексты, которые пишет сервер, есть на пяти языках — значения `Locale`:

| `Locale` | Язык |
|---|---|
| `ru` | русский, язык по умолчанию |
| `en` | английский |
| `kk` | казахский (кириллица) |
| `uz` | узбекский (латиница) |
| `de` | немецкий |

Другое значение в теле запроса — `VALIDATION_FAILED`. Переводы на `kk`, `uz` и `de` — машинные.

**Откуда берётся язык текста.** Язык интерфейса и язык текстов сервера выбираются независимо:

| Текст | Язык |
|---|---|
| Строки интерфейса приложений | язык приложения: выбор человека в приложении, иначе язык браузера |
| Письма сотруднику: вход, низкая оценка, письмо недели | `locale` получателя (`StaffMember.locale`) |
| Письмо регистрации бизнеса | `locale` из `POST /auth/sign-up` или `POST /auth/social/{provider}/start`, без него `ru`; если адрес уже принадлежит сотруднику, приходит письмо входа на его языке |
| Письмо по приглашению сотрудника | `locale` владельца, создавшего приглашение |
| Письмо восстановления гостю | заголовок `Accept-Language` запроса `POST /guest/recovery/email` |
| Напоминания, поздравление с днём рождения, `referral.rewarded`, `pack.used`, `redemption.confirm` | язык владельца бизнеса |
| Названия встроенных отчётов и наборов картинок (`LocalizedText`) | язык приложения; нет перевода — `en` |
| Тексты владельца: название бизнеса, названия наград и уровней в attrs, рассылки, опросы, предложения партнёров, сохранённые отчёты | как написаны: сервер их не переводит |
| Тексты гостя: отзывы, ответы на опросы | как написаны |

**Язык владельца бизнеса** — `locale` самого раннего действующего владельца (Owner) бизнеса. Если он сменит язык, следующие тексты сервера для бизнеса пойдут на новом языке.

**Язык сотрудника** — `StaffMember.locale`. Как и `email`, его видят только сам сотрудник и Owner. Владелец, зарегистрировавший бизнес, получает `locale` из регистрации (без него `ru`), приглашённый сотрудник — `locale` пригласившего владельца. Свой язык меняет любой сотрудник, и владелец, и кассир, а чужой — никто: `PATCH /entities/staff/{свой id}` `{ "locale": "kk" }` → `200`. Отказы по порядку:

1. кассир меняет что-то кроме `locale` — `FORBIDDEN` (как раньше, кассир не меняет сущности);
2. значение не из `Locale` — `VALIDATION_FAILED`, `details.field: "locale"`;
3. неизвестный сотрудник — `NOT_FOUND`; кассиру чужой сотрудник — `FORBIDDEN`;
4. `locale`, `lowRatingEmails` или `weeklyEmails` в изменении другого сотрудника, даже от владельца, — `FORBIDDEN`, и другие поля этого запроса тоже не меняются.

**`Accept-Language`.** SDK отправляет язык приложения в заголовке `Accept-Language` каждого запроса. Сервер читает его там, где пишет текст человеку без сохранённого языка, — сейчас это письмо восстановления гостю. Из списка сервер берёт поддерживаемый тег с самым большим `q` (при равных `q` — первый в списке; теги с `q=0` и `*` пропускаются). Тег сравнивается по первой части, без учёта регистра: `uz`, `uz-Latn`, `uz-UZ`, `uz-Latn-UZ` → `uz` (`uz-Cyrl` тоже `uz`: узбекские тексты есть только латиницей); `kk-KZ` → `kk`; `de-AT` → `de`; `en-GB` → `en`. Нет поддерживаемого тега, заголовок испорчен или его нет — `ru`. Из-за заголовка запрос не получает отказ. Например, `fr-FR, uz-Latn;q=0.9, ru;q=0.8` → `uz`.

**`LocalizedText`** — текст на нескольких языках в описаниях встроенных отчётов ([`report-definition.schema.json`](../packages/protocol/schemas/report-definition.schema.json): `title`, `description`) и наборов картинок ([`asset-pack.schema.json`](../packages/protocol/schemas/asset-pack.schema.json): `title`). Это объект с ключами `Locale`: `ru` и `en` обязательны, `kk`, `uz` и `de` — по желанию, других ключей нет, пустые строки нельзя. Если перевода на язык приложения нет, приложение показывает `en`. Поэтому сторонним отчётам и наборам не обязательно добавлять три новых языка.

## Карты в Wallet

Гость может добавить свою карту бизнеса в Apple Wallet или Google Wallet ([ADR-0016](adr/0016-wallet-passes.md)). Карта в Wallet (Wallet pass) — копия одной программы одного клиента: название бизнеса, программа, баланс и код карты (Pass code), который кассир сканирует камерой. Карты в Wallet есть на любом тарифе.

**Какие кошельки включены, решает сервер.** Каждый кошелёк включается своими ключами в настройках сервера; список включённых сервер отдаёт в `GET /meta` (`walletProviders`). Приложение показывает кнопки только включённых кошельков. Выключенный кошелёк на всех операциях отвечает `NOT_FOUND`.

```
POST /guest/customers/{id}/wallet-passes  { programId, provider: apple|google } → { provider, url, expiresAt? }
GET  /wallet/apple/download/{token}       → файл .pkpass, без входа
```

**Одна карта на клиента, программу и кошелёк.** Повторный запрос для той же тройки возвращает ту же карту: тот же серийный номер и тот же Pass code. Повтор с тем же `Idempotency-Key` возвращает сохранённый ответ. Язык надписей на карте — язык из `Accept-Language` запроса, он сохраняется вместе с картой.

**Проверки по порядку:**
1. сессия гостя (`UNAUTHENTICATED`);
2. `provider` нет в `walletProviders` — `NOT_FOUND`;
3. чужой, неизвестный или выбывший клиент — `NOT_FOUND`;
4. `programId` — не активная программа бизнеса этого клиента: `VALIDATION_FAILED`, `details.field: "programId"`;
5. ограничение частоты запросов устройства (`RATE_LIMITED`).

**Apple.** `url` — путь `/api/v1/wallet/apple/download/{token}`. Ссылка работает до `expiresAt` (10 минут), скачивать можно несколько раз; повторный запрос выдаёт новую ссылку. Cookie не нужна, поэтому файл открывается и из установленного на iOS приложения. Файл — zip с `pass.json`, `manifest.json` (SHA-1 каждого другого файла), `signature` (подпись PKCS#7 файла `manifest.json`) и картинками PNG. Неизвестная или истёкшая ссылка, аннулированная карта или выключенный Apple Wallet — `NOT_FOUND`.

**Google.** `url` — ссылка сохранения `https://pay.google.com/gp/v/save/<jwt>`. JWT содержит класс и объект карты целиком, поэтому сервер при запросе не обращается к Google. Имитация Google в тестовых сборках может вести на другой адрес, но JWT всегда последний сегмент пути.

**Что на карте:**
- название бизнеса и логотип, название программы;
- баланс каждого счётчика числом;
- «До награды: N» или «Награда ждёт»; уровень, если он есть;
- QR-код с Pass code, под ним первые и последние 4 символа кода;
- на обороте — «Открыть карту» (`/cards/<businessId>`), как пользоваться картой, ссылка на политику (`/privacy#wallet`).

**Поля карты, на которые можно опереться** (остальное — оформление, его выбирает сервер):

| Apple (`pass.json`) | Google (объект в JWT) | Что это |
|---|---|---|
| `serialNumber` | `id` = `<issuer>.<serialNumber>` | id карты; тот же `passId` в `/_test/wallet-updates` |
| `barcodes[0]`: `format: "PKBarcodeFormatQR"`, `message` | `barcode`: `type: "QR_CODE"`, `value` | Pass code |
| `storeCard.primaryFields`: ключ `balance.<counter>`, числовое `value`, `changeMessage` с `%@` | `loyaltyPoints.balance.int` (первый счётчик), `secondaryLoyaltyPoints` (второй) | баланс |
| `locations[]`: `latitude`, `longitude`, `relevantText` | — | точки рядом |
| `backgroundColor` = `rgb(r, g, b)` | `hexBackgroundColor` | фирменный цвет с `branding`, иначе цвет сервиса |
| `voided: true`, без `barcodes` и `balance.*` | `state: "INACTIVE"` | аннулированная карта |

Ещё в `pass.json`: `formatVersion: 1`, `passTypeIdentifier`, `teamIdentifier`, `authenticationToken` (не короче 16 символов), `webServiceURL`, `organizationName` (название бизнеса). JWT Google: `aud: "google"`, `typ: "savetowallet"`, в `payload` — `loyaltyClasses` и `loyaltyObjects`, у объекта `state: "ACTIVE"`.

Логотип и фирменный цвет бизнеса на карте — только с функцией тарифа `branding`, как и в приложении. Без неё карта выглядит как сервисная и на обороте написано «Работает на nextcupfree».

**Pass code** — 26 символов из алфавита Guest code, свой у каждой карты, не меняется. Регистр букв и пробелы по краям не важны: кассир может ввести код вручную как угодно. Кассир сканирует его камерой на странице кассы: `POST /registers/{id}/lookup` принимает Pass code в поле `guestCode` и ведёт себя как поиск по Guest code — скан появляется в ленте кассы. Код работает только в своём бизнесе: код другого бизнеса, аннулированной карты или неизвестный код — `NOT_FOUND`. Чужой снимок кода позволяет только начислить отметки этому гостю; списание по-прежнему подтверждается уведомлением ([ADR-0002](adr/0002-push-required-for-redemption.md)).

**Обновления — только служебные.** Карта обновляется при каждом изменении баланса (начисление, бонусы, корректировка, сгорание, перенос, списание), при изменении программы, бизнеса, точек и тарифа — обычно в пределах нескольких секунд. Apple показывает на экране блокировки сообщение об изменении баланса, например «Отметки: 5». Google обновляет карту молча и присылает уведомление, только когда награда стала доступна. Рассылки и напоминания через Wallet не отправляются.

**Рядом с точкой (только Apple).** У точки есть необязательные `coordinates: { lat, lng }` (широта от −90 до 90, долгота от −180 до 180, иначе `VALIDATION_FAILED`, `details.field: "coordinates"`, `details.reason: "range"`; `null` в `PATCH` убирает координаты). В карту попадают точки программы (`program.locationIds` или все точки бизнеса) с координатами, по порядку создания, не больше 10. Рядом с ними iPhone сам показывает карту на экране блокировки с надписью «Рядом: <точка>»; доступ к геопозиции у гостя не запрашивается.

**Веб-сервис Apple Wallet.** Маршруты определены Apple; устройство гостя вызывает их по адресу `webServiceURL` из `pass.json` — `<адрес приложения гостя>/api/v1/wallet/apple`:

```
POST   /wallet/apple/v1/devices/{deviceLibraryIdentifier}/registrations/{passTypeIdentifier}/{serialNumber}  { pushToken } → 201 | 200
DELETE /wallet/apple/v1/devices/{deviceLibraryIdentifier}/registrations/{passTypeIdentifier}/{serialNumber}  → 200
GET    /wallet/apple/v1/devices/{deviceLibraryIdentifier}/registrations/{passTypeIdentifier}?passesUpdatedSince=<tag> → { serialNumbers, lastUpdated } | 204
GET    /wallet/apple/v1/passes/{passTypeIdentifier}/{serialNumber}  → .pkpass | 304
POST   /wallet/apple/v1/log  { logs } → 200
```

- Регистрация, отмена регистрации и получение карты требуют `Authorization: ApplePass <authenticationToken>` из `pass.json` этой карты; неверный или пустой токен, неизвестный номер или чужой тип карты — `401`.
- Регистрация — `201` для нового устройства, `200` для уже зарегистрированного (токен пуша обновляется). Отмена — `200`, даже если устройства не было.
- Список номеров — карты, на которые подписано устройство и которые изменились после метки `passesUpdatedSince` (`lastUpdated` прошлого ответа; без метки — все). Нет таких — `204`.
- Получение карты отдаёт `Last-Modified`; `If-Modified-Since` не раньше последнего изменения — `304`.
- Журнал: сервер считает записи, но не хранит и не пишет их текст.

После изменения карты сервер отправляет пуш Apple на каждое зарегистрированное устройство; устройство само забирает новую версию.

**Удаление и объединение.** Когда клиент выбывает (удаление данных гостя или любая другая причина), его карты в Wallet аннулируются сразу: Pass code перестаёт работать, карта Apple приходит с `voided: true`, без кода и баланса, объект Google становится неактивным. Через 30 дней сервер удаляет аннулированные карты и регистрации устройств. При объединении карт гостя после восстановления (см. «API гостя», «Восстановление») карты в Wallet переходят к оставшемуся клиенту, и их код находит его; если у оставшегося клиента уже есть карта той же программы в том же кошельке, перешедшая карта аннулируется.

**Данные.** Карта Apple хранится на устройстве гостя, Apple получает только токен пуша. Объект Google хранится у Google, за пределами России: название бизнеса и программы, баланс и Pass code, без имени, телефона и email. Передачу начинает сам гость нажатием «Добавить в Google Wallet»; об этом сказано в политике конфиденциальности.

## Тестовое расширение

Пути `/_test/*` есть **только в тестовых сборках** сервера и mock-сервера и никогда не доступны в продакшене. Ими пользуются тесты на соответствие протоколу:

| Путь | Что делает |
|---|---|
| `POST /_test/reset` | удаляет все данные и сбрасывает сдвиг времени |
| `POST /_test/businesses` | создаёт бизнес с точками, кассами и программой. Точки называются `Location 1`, `Location 2`, …, кассы — `Register 1`, `Register 2`, … со сквозной нумерацией по бизнесу в порядке создания; `plan` меняет бесплатный тариф (`id` заменяет id тарифа, по умолчанию `free`: другой id делает тариф платным, и пробный период недоступен; `features` заменяют функции, `quotas` дополняют квоты) |
| `POST /_test/staff-sessions` | создаёт сотрудника и выдаёт ему сессию (cookie) |
| `POST /_test/clock` | сдвигает время сервера, чтобы проверять лимиты и сроки (сгорание, напоминания) |
| `POST /_test/plan-payments/{id}/settle` | сообщает результат оплаты тарифа вместо платёжного провайдера (`succeeded` или `canceled`); уже завершённая оплата не меняется (см. «Оплата тарифа») |
| `POST /_test/social/authorize` | отвечает параметрами, которые имитация провайдера вернула бы в приложение для состояния `state` и кабинета `subject` (`email`, `emailVerified` — что сообщает провайдер; имитации Telegram и VK ID, как и настоящие, email не сообщают, имитации Google и Apple сообщают подтверждённый); их передают в `…/complete`. Имитация Apple, как и настоящий Apple, отвечает формой: чтобы пройти весь путь, параметры вместе с `state` отправляют в `POST /social/apple/return/<app>` и в `…/complete` передают то, что пришло в `Location`. В тестовых сборках `authorizeUrl` имитации содержит параметр `state` |
| `GET /_test/notifications?customerId=` | уведомления, которые сервер отправил бы (в тестовой сборке ничего не доставляется), с payload и `confirmToken`; рассылка появляется, когда наступило время доставки получателю, напоминание — когда оно доставлено |
| `GET /_test/emails?to=` | письма, которые сервер отправил бы: вход, регистрация, приглашение, восстановление — с токенами, низкая оценка (`low-rating`) — без токена, письмо недели (`weekly`) — с токеном отписки и содержимым в поле `weekly` |
| `GET /_test/wallet-updates?customerId=` | обновления карт в Wallet, которые сервер отправил бы: пуш Apple на зарегистрированное устройство (`apns`), обновление объекта или класса Google (`object`, `class`) — с балансом на карте, состоянием и признаком уведомления |

## См. также

- [Архитектура](architecture.md) — где протокол живёт в monorepo
- [Глоссарий](../GLOSSARY.md) — термины сущностей протокола
- [ADR-0001](adr/0001-public-frontend-private-server.md) — протокол как единственная связь с сервером

[← Описание продукта](vision.md) · [К README](../README.ru.md) · [Протокол →](protocol.md)

# Архитектура

> Термины — по [GLOSSARY.md](../GLOSSARY.md). Решения — в [docs/adr](./adr).

## Две части

| | Публичный репозиторий `nextcupfree/nextcupfree` | Приватный репозиторий `nextcupfree/server` |
|---|---|---|
| Что внутри | клиентское приложение, админка, протокол, SDK, UI, наборы картинок, механики, отчёты, mock-сервер, тесты на соответствие протоколу | рабочий сервер (его архитектура описана в этом же приватном репозитории), скрипты деплоя |
| Лицензия | AGPL-3.0 + CLA (ADR-0007) | закрытый код |
| CI | только проверки, без секретов (ADR-0006) | — |

Связь между ними — версионированный **протокол** и набор **тестов на соответствие** ему (ADR-0001).

## Публичный monorepo

```
nextcupfree/
├── apps/
│   ├── client/            # PWA гостя: nextcupfree.com
│   └── admin/             # PWA владельца и кассира: admin.nextcupfree.com
├── packages/
│   ├── protocol/          # OpenAPI + JSON Schema, версия протокола (semver)
│   ├── sdk/               # типизированный клиент протокола (генерируется из protocol)
│   ├── ui/                # общие React-компоненты, темы, i18n (ru, en)
│   ├── assets/            # наборы картинок: packs/<id>/pack.json + иконки
│   ├── mechanics/         # реестр type → компоненты (гость и админка) + описание конфига
│   ├── reports/           # описания отчётов: <id>.json (запрос + способ показа)
│   └── conformance/       # тесты протокола для любого сервера
├── tools/
│   └── mock-server/       # упрощённый сервер в памяти для разработки
├── docs/                  # проектная документация (RU), ADR
├── GLOSSARY.md
└── .github/               # CI только для проверок, Dependabot, CODEOWNERS
```

**Стек:** TypeScript, pnpm workspaces, Vite, React, Vitest, Playwright. Node ≥ 24.

### Как зависят пакеты

```
apps/client ─┐
apps/admin  ─┼─► sdk ─► protocol
             ├─► ui
             ├─► mechanics ─► assets
             └─► reports (только admin)
tools/mock-server ─► protocol
packages/conformance ─► sdk ─► protocol   (запускается против любого URL сервера)
```

## Домены и маршруты (ADR-0003)

| Адрес | Что отдаёт |
|---|---|
| `https://nextcupfree.com/q/<registerCode>` | ссылка из QR-кода; открывает клиентское приложение и регистрирует скан |
| `https://nextcupfree.com/*` | клиентское приложение (статика) |
| `https://nextcupfree.com/api/v1/*` | API для гостя |
| `https://admin.nextcupfree.com/*` | админка (статика) |
| `https://admin.nextcupfree.com/api/v1/*` | API для сотрудников (тот же сервер) |

Статику и API отдаёт один reverse proxy. Cookie гостя: HttpOnly, Secure, SameSite=Lax, на `nextcupfree.com`, Max-Age 400 дней. У админки отдельная cookie сессии на своём поддомене.

## Как появляется гибкость без изменений сервера (ADR-0004)

| Хотим | Как делаем | Что меняем |
|---|---|---|
| Новый набор картинок (пицца, пончики) | `packages/assets/packs/<id>/` | только фронтенд. Сервер хранит строку `assetPack` |
| Новое поле в админке, например «любимый напиток» или «уровень гостя» | пишем в `attrs.<область>.<имя>` | только фронтенд. Сервер хранит JSON и проверяет права области |
| Новый отчёт любого вида | файл `packages/reports/<id>.json` с запросом на языке отчётов | только фронтенд |
| Новые данные, которых нет в ядре (меню, акции, анкеты) | пользовательский вид сущности `x-<имя>` | только фронтенд |
| Новая механика (баллы, визиты) | компонент в `packages/mechanics` + конфиг счётчиков программы | только фронтенд |
| Новая платная функция | флаг в `features` тарифа + проверка во фронтенде | только данные тарифа. Если функция меняет ядро (рассылки, квоты), её проверяет сервер |

Что сервер **не** делает без изменений: новые виды операций со счётчиками, новые правила подтверждения, новые типы квот, новые каналы уведомлений. Это ядро.

## Гость, устройства и уведомления

```
Guest ──< Device (браузер Safari, установленное приложение iOS, Chrome Android…)
  │           └── Push subscription (у устройства 0..1)
  └──< Customer (по одному на бизнес) ──< Marketing consent
```

- **Как узнаём гостя.** HttpOnly-cookie с непрозрачным токеном устройства. Устройства одного гостя объединяются через Install link (ADR-0008), passkey или email.
- **Встроенные браузеры** (Telegram, VK, Instagram, Google Lens) распознаём по User-Agent и показываем «Откройте в Safari / Chrome»: у них отдельные cookie, и уведомления там не работают.
- **Push-ready** = у любого устройства гостя есть рабочая подписка + есть Marketing consent этого бизнеса.
- **Уведомления**: Web Push (VAPID). Публичный ключ получаем из `GET /api/v1/meta`, приватный ключ — только на сервере.

## Реальное время

SSE (`text/event-stream`):
- **Касса** подписывается на `GET /api/v1/registers/{id}/events` и получает `scan.created`, `customer.pushReady`, `redemption.confirmed` и т. д.
- **Гость** подписывается на `GET /api/v1/guest/events` и получает `accrual.created`, `redemption.requested` и `redemption.confirmed`.

## Версии

- `packages/protocol` имеет semver-версию. Сервер отдаёт `GET /api/v1/meta` → `{ protocol: "0.1.0", supports: ">=0.1.0 <0.2.0", vapidPublicKey?, … }`.
- Если версия фронтенда не входит в `supports`, фронтенд показывает «Доступно обновление — обновите страницу».

## Тестирование

- **Unit**: Vitest.
- **E2E**: Playwright против `tools/mock-server` (сценарии скан → начисление → push-ready → списание → подтверждение).
- **Conformance**: `pnpm conformance --server <url>`, прогоняется против mock-сервера в CI и против приватного сервера локально.

## Деплой и безопасность

См. [security.md](./security.md).

## См. также

- [Протокол](protocol.md) — смысл API, attrs, сущности, ошибки
- [Безопасность и деплой](security.md) — CI, деплой, защита приложения
- [ADR-0004](adr/0004-flexible-core.md) — гибкость без изменений сервера

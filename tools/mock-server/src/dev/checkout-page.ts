// Simulated payment provider page (docs/protocol.md, «Оплата тарифа»): `GET /_dev/checkout/{id}`
// shows the Plan payment with «Оплатить» and «Отказаться»; each button posts to
// `/_dev/checkout/{id}/succeeded|canceled`, settles the payment and sends the Owner back to the
// admin app (`/plan?payment=<id>`), as a real provider would. Test builds only; no scripts.
import type { IncomingMessage, ServerResponse } from "node:http";
import type { App } from "../app.ts";
import { logger } from "../platform/log.ts";
import { returnUrl, settlePlanPayment } from "../services/plan-payments.ts";
import type { PlanPaymentRec } from "../store/store.ts";

const log = logger("dev-checkout");

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const rub = (kopecks: number) => new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB", maximumFractionDigits: 0 }).format(kopecks / 100);

// Browsers apply `form-action` to the redirect after a form post too: the admin app origin must be allowed.
function headersFor(app: App) {
  return {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Security-Policy": `default-src 'none'; style-src 'unsafe-inline'; form-action 'self' ${new URL(app.config.adminAppUrl).origin}`,
  };
}

function page(p: PlanPaymentRec): string {
  const id = escape(p.id);
  const buttons =
    p.status === "pending"
      ? `<form method="post" action="/_dev/checkout/${id}/succeeded"><button type="submit">Оплатить</button></form>
<form method="post" action="/_dev/checkout/${id}/canceled"><button type="submit">Отказаться</button></form>`
      : `<p>Оплата уже завершена: ${escape(p.status)}.</p>`;
  return `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><title>mock-server · оплата тарифа</title>
<style>body{font:16px system-ui,sans-serif;margin:2rem;max-width:30rem}form{display:inline-block;margin-right:1rem}button{font:inherit;padding:.5rem 1rem}</style>
</head><body>
<h1>Имитация оплаты</h1>
<p>Платёжный провайдер не подключён: эта страница заменяет его в тестовой сборке. Деньги не списываются.</p>
<p>Тариф nextcupfree, ${p.days} дн. — <strong>${escape(rub(p.price.amount))}</strong></p>
${buttons}
</body></html>`;
}

export function checkoutPage(app: App, req: IncomingMessage, res: ServerResponse, path: string): boolean {
  const m = /^\/_dev\/checkout\/([^/]+)(?:\/(succeeded|canceled))?\/?$/.exec(path);
  if (!m || !app.config.testSupport) return false;
  const id = decodeURIComponent(m[1] ?? "");
  const result = m[2] as "succeeded" | "canceled" | undefined;
  const payment = app.store.planPayments.get(id);
  const headers = headersFor(app);
  if (!payment) {
    res.writeHead(404, headers).end("<!doctype html><title>404</title><p>Оплата не найдена.</p>");
    return true;
  }
  if (result === undefined && req.method === "GET") {
    log.debug("page", { paymentId: id, status: payment.status });
    res.writeHead(200, headers).end(page(payment));
    return true;
  }
  if (result !== undefined && req.method === "POST") {
    settlePlanPayment(app, id, result);
    log.debug("settled by the page", { paymentId: id, result });
    res.writeHead(303, { Location: returnUrl(app, id), "Cache-Control": "no-store" }).end();
    return true;
  }
  return false;
}

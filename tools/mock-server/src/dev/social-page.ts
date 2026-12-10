// Simulated Social provider page (docs/protocol.md, «Вход через провайдеров»):
// `GET /_dev/social/{provider}?state=…` asks which provider account signs in; the form posts to the
// same path, the page issues the simulated provider's code and sends the browser back to the app
// (`/social/<provider>?state=…&code=…`), as a real provider would. A provider that answers with a
// form (Apple) gets a second page whose button posts `state`, `code` and a name to the app's
// `socialReturn`, as Apple's page does (Apple submits it by script; this page has no scripts).
import type { IncomingMessage, ServerResponse } from "node:http";
import type { App } from "../app.ts";
import { logger } from "../platform/log.ts";
import { authorize, callbackUrl, liveState, returnsByForm, returnUrl, withoutEmail } from "../services/social.ts";

const log = logger("dev-social");
const maxFormBytes = 4096;

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const providerNames: Record<string, string> = { telegram: "Telegram", yandex: "Яндекс ID", vk: "VK ID", google: "Google", apple: "Apple" };

// Browsers apply `form-action` to the redirect after a form post too: both app origins must be allowed.
function headersFor(app: App) {
  const apps = [app.config.guestAppUrl, app.config.adminAppUrl].map((u) => new URL(u).origin).join(" ");
  return {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Security-Policy": `default-src 'none'; style-src 'unsafe-inline'; form-action 'self' ${apps}`,
  };
}

function page(provider: string, state: string): string {
  const name = escape(providerNames[provider] ?? provider);
  const emailField =
    withoutEmail.has(provider)
      ? `<p>${name} не сообщает email.</p>`
      : `<label>Email у провайдера <input name="email" type="email" autocomplete="off"></label>
<label class="row"><input name="emailVerified" type="checkbox" value="1" checked> email подтверждён</label>`;
  return `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><title>mock-server · вход через ${name}</title>
<style>body{font:16px system-ui,sans-serif;margin:2rem;max-width:30rem}label{display:block;margin:.75rem 0}input:not([type=checkbox]){display:block;font:inherit;padding:.4rem;width:100%;box-sizing:border-box}.row input{margin-right:.5rem}button{font:inherit;padding:.5rem 1rem}</style>
</head><body>
<h1>Имитация входа: ${name}</h1>
<p>Провайдер не подключён: эта страница заменяет его в тестовой сборке. Один и тот же идентификатор — один и тот же кабинет.</p>
<form method="post">
<input type="hidden" name="state" value="${escape(state)}">
<label>Идентификатор кабинета <input name="subject" required maxlength="64" value="demo"></label>
${emailField}
<button type="submit">Войти</button>
</form>
</body></html>`;
}

/** What a form-answering provider shows last: a form that posts its answer to the app's `socialReturn`. */
function formReturnPage(provider: string, action: string, fields: Record<string, string>): string {
  const name = escape(providerNames[provider] ?? provider);
  const hidden = Object.entries(fields)
    .map(([k, v]) => `<input type="hidden" name="${escape(k)}" value="${escape(v)}">`)
    .join("\n");
  return `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><title>mock-server · вход через ${name}</title>
<style>body{font:16px system-ui,sans-serif;margin:2rem;max-width:30rem}button{font:inherit;padding:.5rem 1rem}</style>
</head><body>
<h1>Имитация входа: ${name}</h1>
<p>${name} отвечает формой: она уходит на сервер, а сервер возвращает вас в приложение.</p>
<form method="post" action="${escape(action)}">
${hidden}
<button type="submit">Вернуться в приложение</button>
</form>
</body></html>`;
}

function readForm(req: IncomingMessage): Promise<URLSearchParams> {
  return new Promise((resolve, reject) => {
    let text = "";
    req.setEncoding("utf8");
    req.on("data", (chunk: string) => {
      if (text.length < maxFormBytes) text += chunk;
    });
    req.on("end", () => resolve(new URLSearchParams(text.slice(0, maxFormBytes))));
    req.on("error", reject);
  });
}

function gone(app: App, res: ServerResponse): true {
  res.writeHead(404, headersFor(app)).end("<!doctype html><title>404</title><p>Вход не найден или устарел. Начните заново.</p>");
  return true;
}

export function socialPage(app: App, req: IncomingMessage, res: ServerResponse, path: string): boolean {
  const m = /^\/_dev\/social\/([a-z][a-z0-9-]{1,31})\/?$/.exec(path);
  if (!m || !app.config.testSupport) return false;
  const provider = m[1] ?? "";
  if (req.method === "GET") {
    const state = new URL(req.url ?? "/", "http://mock.local").searchParams.get("state") ?? "";
    const rec = liveState(app, state);
    if (!rec || rec.provider !== provider) return gone(app, res);
    log.debug("page", { provider, app: rec.app });
    res.writeHead(200, headersFor(app)).end(page(provider, state));
    return true;
  }
  if (req.method !== "POST") return false;
  void readForm(req).then(
    (form) => {
      const state = form.get("state") ?? "";
      const subject = (form.get("subject") ?? "").trim();
      const rec = liveState(app, state);
      if (!rec || rec.provider !== provider || subject === "" || subject.length > 64) {
        gone(app, res);
        return;
      }
      const email = form.get("email")?.trim();
      const { params } = authorize(app, { state, subject, ...(email ? { email, emailVerified: form.get("emailVerified") === "1" } : {}) });
      if (returnsByForm.has(provider)) {
        log.debug("authorized by the page, answering with a form", { provider, app: rec.app });
        // Like Apple's first answer: the name comes along, and the server must drop it.
        const fields = { ...params, state, user: JSON.stringify({ name: { firstName: "Demo", lastName: "Guest" } }) };
        res.writeHead(200, headersFor(app)).end(formReturnPage(provider, returnUrl(app, rec), fields));
        return;
      }
      const back = new URL(callbackUrl(app, rec));
      back.searchParams.set("state", state);
      for (const [k, v] of Object.entries(params)) back.searchParams.set(k, v);
      log.debug("authorized by the page", { provider, app: rec.app });
      res.writeHead(303, { Location: back.toString(), "Cache-Control": "no-store" }).end();
    },
    (err: unknown) => {
      log.error("form read failed", { error: err instanceof Error ? err.message : String(err) });
      res.writeHead(400).end();
    },
  );
  return true;
}

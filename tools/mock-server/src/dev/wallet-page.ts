// Simulated Google Wallet save page (docs/protocol.md «Карты в Wallet»): the mock's Google save link
// `/_dev/wallet/google/<jwt>` shows the card from the JWT; «Сохранить» posts to the same path and
// marks the pass saved, as Google would after the guest confirms. No scripts.
import type { IncomingMessage, ServerResponse } from "node:http";
import type { App } from "../app.ts";
import { logger } from "../platform/log.ts";
import { markGoogleSaved, saveJwtClaims } from "../services/wallet.ts";

const log = logger("dev-wallet");
const pathRe = /^\/_dev\/wallet\/google\/([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*)$/;

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const text = (v: unknown) => (typeof v === "string" || typeof v === "number" ? escape(String(v)) : "");

const headers = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'",
};

const style =
  "body{font:16px system-ui,sans-serif;margin:2rem;max-width:30rem}.card{border-radius:1rem;padding:1rem 1.25rem;color:#fff;margin:1rem 0}.card p{margin:.25rem 0}button{font:inherit;padding:.5rem 1rem}";

type Obj = Record<string, unknown>;
const field = (o: Obj | undefined, ...path: string[]): unknown => path.reduce<unknown>((v, k) => (v && typeof v === "object" ? (v as Obj)[k] : undefined), o);

function page(cls: Obj | undefined, object: Obj | undefined, saved: boolean): string {
  const color = /^#[0-9a-f]{6}$/i.test(String(object?.["hexBackgroundColor"] ?? "")) ? String(object?.["hexBackgroundColor"]) : "#6b3e26";
  const points = field(object, "loyaltyPoints");
  const body = saved
    ? "<p><strong>Карта сохранена.</strong> Эту вкладку можно закрыть.</p>"
    : `<form method="post"><button type="submit">Сохранить</button></form>`;
  return `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><title>mock-server · Google Wallet</title><style>${style}</style></head><body>
<h1>Имитация Google Wallet</h1>
<p>Google Wallet не подключён: эта страница заменяет его в тестовой сборке.</p>
<div class="card" style="background:${color}">
<p><strong>${text(cls?.["issuerName"])}</strong> · ${text(cls?.["programName"])}</p>
<p>${text(field(points as Obj, "label"))}: ${text(field(points as Obj, "balance", "int"))}</p>
<p>Код карты: ${text(field(object, "barcode", "alternateText"))}</p>
</div>
${body}
</body></html>`;
}

function gone(res: ServerResponse): true {
  res.writeHead(404, headers).end("<!doctype html><title>404</title><p>Ссылка не найдена или карта больше не действует.</p>");
  return true;
}

export function walletPage(app: App, req: IncomingMessage, res: ServerResponse, path: string): boolean {
  const m = pathRe.exec(path);
  if (!m || !app.config.testSupport || !app.config.walletProviders.includes("google")) return false;
  const claims = saveJwtClaims(m[1] ?? "");
  const cls = claims?.payload?.loyaltyClasses?.[0];
  const object = claims?.payload?.loyaltyObjects?.[0];
  if (!object || object["state"] !== "ACTIVE") return gone(res);
  if (req.method === "GET") {
    log.debug("page");
    res.writeHead(200, headers).end(page(cls, object, false));
    return true;
  }
  if (req.method !== "POST") return false;
  req.resume();
  req.on("end", () => {
    if (!markGoogleSaved(app, String(object["id"] ?? ""))) {
      gone(res);
      return;
    }
    res.writeHead(200, headers).end(page(cls, object, true));
  });
  return true;
}

// Dev panel: `GET /_dev/push` lists the notifications the mock would have sent.
// Each item links to the guest app as if the notification was tapped. No scripts.
import type { IncomingMessage, ServerResponse } from "node:http";
import type { App } from "../app.ts";
import { logger } from "../platform/log.ts";

const log = logger("dev-panel");

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * Link a notification tap would open: the payload URL with the confirmation token for the guest app;
 * a broadcast without a link opens the card of its business, a Survey invitation the card with the survey (as the guest
 * app's service worker does).
 */
export function tapUrl(guestAppUrl: string, payload: { kind?: string; url?: string; confirmToken?: string; businessId?: string; surveyId?: string }): string {
  if (payload.kind === "broadcast" && payload.businessId && payload.surveyId) {
    return `${guestAppUrl}/cards/${encodeURIComponent(payload.businessId)}?survey=${encodeURIComponent(payload.surveyId)}`;
  }
  // A Broadcast without a link and a Reminder open the card of their business, like the service worker.
  const toCard = payload.kind === "broadcast" || payload.kind?.startsWith("reminder.") === true;
  const fallback = toCard && payload.businessId ? `/cards/${encodeURIComponent(payload.businessId)}` : "/";
  const url = new URL(payload.url ?? fallback, `${guestAppUrl}/`);
  if (payload.confirmToken) url.searchParams.set("confirmToken", payload.confirmToken);
  return url.toString();
}

export function devPanel(app: App, req: IncomingMessage, res: ServerResponse, path: string): boolean {
  if (path !== "/_dev/push" && path !== "/_dev/push/") return false;
  if (!app.config.testSupport || req.method !== "GET") return false;
  log.debug("panel requested", { notifications: app.store.notifications.length });
  const rows = app.store.notifications
    .map((n) => {
      const p = n.payload;
      return `<tr><td>${escape(new Date(n.sentAt).toISOString())}</td><td>${escape(n.customerId ?? "")}</td><td>${escape(p.kind)}</td>` +
        `<td><b>${escape(p.title)}</b><br>${escape(p.body)}</td><td><a href="${escape(tapUrl(app.config.guestAppUrl, p))}">Tap</a></td></tr>`;
    })
    .join("\n");
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta http-equiv="refresh" content="5">
<title>mock-server · simulated push</title>
<style>body{font:14px system-ui,sans-serif;margin:2rem}table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:.4rem .6rem;text-align:left;vertical-align:top}</style>
</head><body>
<h1>Simulated push</h1>
<p>Notifications the mock server would have sent, newest first. Nothing is delivered. “Tap” opens the guest app like a notification click.</p>
<table><thead><tr><th>Sent</th><th>Customer</th><th>Kind</th><th>Message</th><th></th></tr></thead>
<tbody>${rows || '<tr><td colspan="5">No notifications yet.</td></tr>'}</tbody></table>
</body></html>`;
  res.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
  });
  res.end(html);
  return true;
}

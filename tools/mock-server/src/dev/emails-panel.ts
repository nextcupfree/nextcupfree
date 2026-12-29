// Dev panel: `GET /_dev/emails` lists the emails the mock would have sent, as clickable links
// into the admin app (sign-in, sign-up, invite, low ratings, unsubscribe) or the guest app (recovery). No scripts.
import type { IncomingMessage, ServerResponse } from "node:http";
import type { App } from "../app.ts";
import { emailLink } from "../models/email.ts";
import { logger } from "../platform/log.ts";

export { emailLink };

const log = logger("dev-emails");

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function emailsPanel(app: App, req: IncomingMessage, res: ServerResponse, path: string): boolean {
  if (path !== "/_dev/emails" && path !== "/_dev/emails/") return false;
  if (!app.config.testSupport || req.method !== "GET") return false;
  log.debug("panel requested", { emails: app.store.emails.length });
  const rows = app.store.emails
    .map(
      (e) =>
        `<tr><td>${escape(new Date(e.sentAt).toISOString())}</td><td>${escape(e.to)}</td><td>${escape(e.kind)}</td>` +
        `<td lang="${escape(e.locale)}">${escape(e.subject)}${e.weekly ? `<pre>${escape(e.text)}</pre>` : ""}</td><td>${escape(e.locale)}</td>` +
        `<td><a href="${escape(emailLink(e, app.config))}">Open link</a></td></tr>`,
    )
    .join("\n");
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta http-equiv="refresh" content="5">
<title>mock-server · simulated emails</title>
<style>body{font:14px system-ui,sans-serif;margin:2rem}table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:.4rem .6rem;text-align:left;vertical-align:top}</style>
</head><body>
<h1>Simulated emails</h1>
<p>Emails the mock server would have sent, newest first. Nothing is delivered. “Open link” opens the link from the email.</p>
<table><thead><tr><th>Sent</th><th>To</th><th>Kind</th><th>Subject</th><th>Locale</th><th></th></tr></thead>
<tbody>${rows || '<tr><td colspan="6">No emails yet.</td></tr>'}</tbody></table>
</body></html>`;
  res.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
  });
  res.end(html);
  return true;
}

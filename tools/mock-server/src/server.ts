// The HTTP server around the shared state.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { App } from "./app.ts";
import { checkoutPage } from "./dev/checkout-page.ts";
import { emailsPanel } from "./dev/emails-panel.ts";
import { socialPage } from "./dev/social-page.ts";
import { walletPage } from "./dev/wallet-page.ts";
import type { Config } from "./platform/config.ts";
import { createRouter } from "./platform/router.ts";
import { devPanel } from "./push/dev-panel.ts";
import { handlers } from "./routes/index.ts";
import { startDispatcher } from "./services/broadcasts.ts";
import { startExpirySweeper } from "./services/expiry.ts";
import { startLowRatingEmails } from "./services/feedback.ts";
import { startSweeper } from "./services/redemption.ts";
import { startReminders } from "./services/reminders.ts";
import { startWalletScanner } from "./services/wallet.ts";
import { startWeeklyEmails } from "./services/weekly-email.ts";

export type Running = { app: App; server: Server; url: string; close: () => Promise<void> };

export async function start(config: Config): Promise<Running> {
  const app = new App(config);
  const router = createRouter(app, handlers, (req, res, path) => devPanel(app, req, res, path) || emailsPanel(app, req, res, path) || checkoutPage(app, req, res, path) || socialPage(app, req, res, path) || walletPage(app, req, res, path));
  const server = createServer((req, res) => void router(req, res));
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(config.port, config.host, resolve);
  });
  app.listening((server.address() as AddressInfo).port);
  const stopTimers = [startSweeper, startDispatcher, startReminders, startExpirySweeper, startLowRatingEmails, startWeeklyEmails, startWalletScanner].map((startTimer) => startTimer(app));
  return {
    app,
    server,
    url: app.baseUrl,
    close: async () => {
      for (const stop of stopTimers) stop();
      app.hub.reset();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

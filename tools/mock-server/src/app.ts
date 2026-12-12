// The mock server: shared state and the HTTP server.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Hub } from "./events/hub.ts";
import { generateVapidPublicKey } from "./push/vapid.ts";
import { checkoutPage } from "./dev/checkout-page.ts";
import { emailsPanel } from "./dev/emails-panel.ts";
import { socialPage } from "./dev/social-page.ts";
import { walletPage } from "./dev/wallet-page.ts";
import { devPanel } from "./push/dev-panel.ts";
import { Clock } from "./platform/clock.ts";
import type { Config } from "./platform/config.ts";
import { Contract } from "./platform/contract.ts";
import { IdempotencyStore } from "./platform/idempotency.ts";
import { logger } from "./platform/log.ts";
import { RateLimiter } from "./platform/rate-limit.ts";
import { createRouter } from "./platform/router.ts";
import { handlers } from "./routes/index.ts";
import { startDispatcher } from "./services/broadcasts.ts";
import { startSweeper } from "./services/redemption.ts";
import { startReminders } from "./services/reminders.ts";
import { startExpirySweeper } from "./services/expiry.ts";
import { startLowRatingEmails } from "./services/feedback.ts";
import { startWalletScanner } from "./services/wallet.ts";
import { Store } from "./store/store.ts";

const log = logger("app");

export class App {
  readonly config: Config;
  readonly contract: Contract;
  readonly store = new Store();
  readonly clock = new Clock();
  readonly hub = new Hub();
  readonly idempotency = new IdempotencyStore();
  readonly limiters = {
    /** Scans per device. */
    scan: new RateLimiter("scan", 20, 60_000),
    /** Emails per address. */
    email: new RateLimiter("email", 10, 60_000),
    /** Survey answers per device. */
    survey: new RateLimiter("survey", 20, 60_000),
    /** Partner joins per IP address (`joinPartner`). */
    partnerJoin: new RateLimiter("partnerJoin", 30, 60_000),
    /** Wallet pass links per device. */
    wallet: new RateLimiter("wallet", 30, 60_000),
  };
  readonly vapidPublicKey = generateVapidPublicKey();
  /** `http://host:port` once listening. */
  baseUrl = "";
  private origins = new Set<string>();

  constructor(config: Config, contract: Contract = Contract.load()) {
    this.config = config;
    this.contract = contract;
  }

  allowedOrigins(): Set<string> {
    return this.origins;
  }

  /** Called once the port is known. */
  listening(port: number): void {
    const host = this.config.host === "0.0.0.0" || this.config.host === "::" ? "127.0.0.1" : this.config.host;
    this.baseUrl = `http://${host.includes(":") ? `[${host}]` : host}:${port}`;
    // The guest and admin app origins are allowed so their dev servers can proxy `/api` here without extra settings.
    this.origins = new Set([
      this.baseUrl,
      `http://localhost:${port}`,
      `http://127.0.0.1:${port}`,
      this.config.guestAppUrl,
      this.config.adminAppUrl,
      ...this.config.origins,
    ]);
    log.info("origins", { allowed: [...this.origins] });
  }

  /** Deletes all data and resets the clock (`POST /_test/reset`). */
  reset(): void {
    this.store.reset();
    this.clock.setOffset(0);
    this.hub.reset();
    this.idempotency.clear();
    this.limiters.scan.clear();
    this.limiters.email.clear();
    this.limiters.survey.clear();
    this.limiters.partnerJoin.clear();
    this.limiters.wallet.clear();
  }
}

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
  const stopSweeper = startSweeper(app);
  const stopDispatcher = startDispatcher(app);
  const stopReminders = startReminders(app);
  const stopExpiry = startExpirySweeper(app);
  const stopLowRatings = startLowRatingEmails(app);
  const stopWallet = startWalletScanner(app);
  return {
    app,
    server,
    url: app.baseUrl,
    close: async () => {
      stopSweeper();
      stopDispatcher();
      stopReminders();
      stopExpiry();
      stopLowRatings();
      stopWallet();
      app.hub.reset();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

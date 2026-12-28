// The mock server: shared state of the HTTP server (`server.ts`) and the in-browser one (`browser.ts`).
import { Hub } from "./events/hub.ts";
import { generateVapidPublicKey } from "#runtime";
import { Clock } from "./platform/clock.ts";
import type { Config } from "./platform/config.ts";
import { Contract } from "./platform/contract.ts";
import { IdempotencyStore } from "./platform/idempotency.ts";
import { logger } from "./platform/log.ts";
import { RateLimiter } from "./platform/rate-limit.ts";
import { type S, Store } from "./store/store.ts";

const log = logger("app");

export class App {
  readonly config: Config;
  readonly contract: Contract;
  readonly store = new Store();
  readonly clock = new Clock();
  readonly hub = new Hub();
  readonly idempotency = new IdempotencyStore();
  /** Called with every recorded notification: the in-browser mock shows them. */
  readonly notificationListeners = new Set<(payload: S["NotificationPayload"]) => void>();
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

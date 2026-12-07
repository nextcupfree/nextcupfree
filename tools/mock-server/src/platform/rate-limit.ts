// Sliding-window rate limiter keyed by caller (device, email address…).
import { rateLimited } from "./errors.ts";
import { logger } from "./log.ts";

const log = logger("rate-limit");

export class RateLimiter {
  private readonly hits = new Map<string, number[]>();
  private readonly name: string;
  private readonly max: number;
  private readonly windowMs: number;

  constructor(name: string, max: number, windowMs: number) {
    this.name = name;
    this.max = max;
    this.windowMs = windowMs;
  }

  /** Records a hit; throws RATE_LIMITED when the window is full. */
  hit(key: string, now: number): void {
    const from = now - this.windowMs;
    const list = (this.hits.get(key) ?? []).filter((t) => t > from);
    if (list.length >= this.max) {
      const oldest = list[0] ?? now;
      const retry = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      log.warn("limited", { limiter: this.name, retryAfterSeconds: retry });
      this.hits.set(key, list);
      throw rateLimited(retry);
    }
    list.push(now);
    this.hits.set(key, list);
  }

  clear(): void {
    this.hits.clear();
  }
}

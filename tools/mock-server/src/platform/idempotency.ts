// Idempotency-Key store: a retry with the same key and request returns the stored response.
import { createHash } from "node:crypto";
import { invalid } from "./errors.ts";
import type { Reply } from "./http.ts";
import { logger } from "./log.ts";

const log = logger("idempotency");
const ttlMs = 24 * 3600 * 1000;

type Entry = { hash: string; reply: Reply; at: number };

/** Stable JSON: object keys sorted, so equal bodies hash equally. */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

export function requestHash(request: unknown): string {
  return createHash("sha256").update(stableStringify(request)).digest("hex");
}

export class IdempotencyStore {
  private readonly entries = new Map<string, Entry>();

  /** The stored reply for a retry; throws VALIDATION_FAILED for the same key with another request. */
  lookup(scope: string, hash: string, now: number): Reply | undefined {
    const entry = this.entries.get(scope);
    if (!entry) return undefined;
    if (now - entry.at > ttlMs) {
      this.entries.delete(scope);
      log.debug("expired", { age: now - entry.at });
      return undefined;
    }
    if (entry.hash !== hash) {
      log.warn("key reused with another request");
      throw invalid("Idempotency-Key", "Idempotency-Key was used with another request");
    }
    log.debug("replay", { status: entry.reply.status });
    return entry.reply;
  }

  /** Stores successful replies only. */
  store(scope: string, hash: string, reply: Reply, now: number): void {
    if (reply.status < 200 || reply.status >= 300) return;
    this.entries.set(scope, { hash, reply, at: now });
  }

  clear(): void {
    this.entries.clear();
  }
}

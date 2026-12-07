// One-time tokens with expiry by the server clock (email links, invites, install links, Guest codes).
import type { App } from "../app.ts";
import { newCode, newToken } from "../platform/ids.ts";
import { logger } from "../platform/log.ts";
import type { TokenKind, TokenRec } from "../store/store.ts";

const log = logger("tokens");

export function issueToken(app: App, kind: TokenKind, ttlMs: number, data: TokenRec["data"] = {}): TokenRec {
  const token = kind === "guest-code" ? newCode(12) : newToken(24);
  const rec: TokenRec = { token, kind, expiresAt: app.clock.now() + ttlMs, used: false, data };
  app.store.tokens.set(token, rec);
  log.debug("issued", { kind, ttlSeconds: Math.round(ttlMs / 1000) });
  return rec;
}

/** A valid (unused, unexpired) token of one of the kinds, without consuming it. */
export function peekToken(app: App, token: string, kinds: readonly TokenKind[]): TokenRec | undefined {
  const rec = app.store.tokens.get(token);
  if (!rec || !kinds.includes(rec.kind)) return undefined;
  if (rec.used || app.clock.now() >= rec.expiresAt) {
    log.debug("rejected", { kind: rec.kind, used: rec.used });
    return undefined;
  }
  return rec;
}

/** Like peekToken, and marks the token used. */
export function consumeToken(app: App, token: string, kinds: readonly TokenKind[]): TokenRec | undefined {
  const rec = peekToken(app, token, kinds);
  if (rec) rec.used = true;
  return rec;
}

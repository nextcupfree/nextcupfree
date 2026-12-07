// Origin check for mutations (CSRF defence on top of SameSite=Lax).
import type { IncomingMessage } from "node:http";
import { deviceCookie, staffCookie } from "./cookies.ts";
import { forbidden } from "./errors.ts";
import { logger } from "./log.ts";

const log = logger("origin");

/**
 * A mutation needs an allowed Origin when it carries an Origin header or an
 * auth cookie; reads and cookie-less calls without Origin pass.
 */
export function checkOrigin(req: IncomingMessage, cookies: Record<string, string>, allowed: Set<string>): void {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return;
  const origin = req.headers.origin;
  const hasAuthCookie = cookies[deviceCookie] !== undefined || cookies[staffCookie] !== undefined;
  if (origin === undefined && !hasAuthCookie) return;
  if (origin !== undefined && allowed.has(origin)) return;
  log.warn("origin rejected", { origin: origin ?? null, method: req.method, path: req.url?.split("?")[0] });
  throw forbidden("origin not allowed");
}

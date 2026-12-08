// HTTP entry point: matches a contract route, checks Origin, validates input,
// applies Idempotency-Key and renders protocol errors.
import type { IncomingMessage, ServerResponse } from "node:http";
import type { App } from "../app.ts";
import { invalidFrom, type OperationId } from "./contract.ts";
import { deviceCookie, parseCookies, staffCookie } from "./cookies.ts";
import { Failure, invalid, notFound, notImplemented } from "./errors.ts";
import { type Ctx, type Handlers, isStream, type Reply } from "./http.ts";
import { requestHash } from "./idempotency.ts";
import { newToken } from "./ids.ts";
import { logger } from "./log.ts";
import { checkOrigin } from "./origin.ts";

const log = logger("http");
const apiBase = "/api/v1";
const maxBodyBytes = 1024 * 1024;

/** Operations outside the mock's scope (the report language, next slice of "Broadcasts and basic reports"). */
export const notImplementedOperations: ReadonlySet<OperationId> = new Set<OperationId>(["runQuery", "runExport"]);

/** Operations whose body depends on `kind`; their handlers validate it. */
const kindBodies: ReadonlySet<OperationId> = new Set<OperationId>(["createEntity", "updateEntity"]);

type Extra = (req: IncomingMessage, res: ServerResponse, path: string) => boolean;

export function createRouter(app: App, handlers: Handlers, extra?: Extra) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const started = performance.now();
    const requestId = newToken(9);
    res.setHeader("X-Request-Id", requestId);
    const url = new URL(req.url ?? "/", "http://mock.local");
    let operationId: string = "-";
    try {
      if (extra?.(req, res, url.pathname)) return;
      if (!url.pathname.startsWith(`${apiBase}/`)) throw notFound("path");
      const path = url.pathname.slice(apiBase.length);
      const matched = app.contract.match(req.method ?? "GET", path);
      if (!matched) throw notFound("path");
      const { route } = matched;
      operationId = route.operationId;
      if (route.testOnly && !app.config.testSupport) throw notFound("path");
      if (notImplementedOperations.has(route.operationId)) throw notImplemented(route.operationId);

      const cookies = parseCookies(req.headers.cookie);
      checkOrigin(req, cookies, app.allowedOrigins());

      const query: Record<string, unknown> = {};
      for (const p of route.params) {
        const raw = p.in === "path" ? matched.params[p.name] : url.searchParams.get(p.name) ?? undefined;
        if (raw === undefined) {
          if (p.required) throw invalid(p.name, `${p.name} is required`);
          continue;
        }
        const holder = { v: raw as unknown };
        if (!p.validate(holder)) throw invalidFrom(p.validate.errors?.[0], p.name);
        if (p.in === "query") query[p.name] = holder.v;
      }

      const mutation = req.method !== "GET";
      const body = mutation ? await readJson(req) : undefined;
      if (route.validateBody && !kindBodies.has(route.operationId)) {
        if (body === undefined) throw invalid("body", "request body is required");
        if (!route.validateBody(body)) throw invalidFrom(route.validateBody.errors?.[0]);
      }

      const ctx: Ctx = {
        app,
        req,
        operationId: route.operationId,
        params: matched.params,
        query,
        body,
        cookies,
        requestId,
        origin: req.headers.origin,
        secure: req.headers["x-forwarded-proto"] === "https",
      };
      const handler = handlers[route.operationId];
      if (!handler) throw notImplemented(route.operationId);

      // Idempotency: scope is the caller identity, the operation and the key.
      const key = mutation && !route.readOnly ? header(req, "idempotency-key") : undefined;
      let scope: string | undefined;
      let hash = "";
      if (key !== undefined) {
        if (key.length < 8 || key.length > 128) throw invalid("Idempotency-Key", "Idempotency-Key must be 8–128 characters");
        const who = cookies[staffCookie] ?? cookies[deviceCookie] ?? "anonymous";
        scope = `${route.operationId}\u0000${who}\u0000${key}`;
        hash = requestHash({ params: matched.params, body });
        const stored = app.idempotency.lookup(scope, hash, app.clock.now());
        if (stored) {
          send(res, stored);
          log.info("replayed", { operationId, status: stored.status, requestId });
          return;
        }
      }

      const result = await handler(ctx);
      if (isStream(result)) {
        log.info("stream opened", { operationId, requestId });
        result.stream(res);
        return;
      }
      if (scope !== undefined) app.idempotency.store(scope, hash, result, app.clock.now());
      send(res, result);
      log.info("request", { method: req.method, operationId, status: result.status, ms: elapsed(started), requestId });
    } catch (err) {
      const failure = err instanceof Failure ? err : internal(err, operationId, requestId);
      if (res.headersSent) {
        res.end();
        return;
      }
      const reply: Reply = { status: failure.status, body: failure.envelope() };
      if (failure.code === "RATE_LIMITED") reply.headers = { "Retry-After": String(failure.details["retryAfterSeconds"] ?? 1) };
      send(res, reply);
      const data = { method: req.method, operationId, status: failure.status, code: failure.code, ms: elapsed(started), requestId };
      if (failure.code === "VALIDATION_FAILED") log.debug("validation failed", { ...data, field: failure.details["field"] });
      log.info("request", data);
    }
  };
}

function internal(err: unknown, operationId: string, requestId: string): Failure {
  log.error("unexpected error", {
    operationId,
    requestId,
    error: err instanceof Error ? err.message : String(err),
    stack: err instanceof Error ? err.stack : undefined,
  });
  return new Failure("INTERNAL", "internal error");
}

function header(req: IncomingMessage, name: string): string | undefined {
  const v = req.headers[name];
  return Array.isArray(v) ? v[0] : v;
}

function elapsed(started: number): number {
  return Math.round((performance.now() - started) * 10) / 10;
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = chunk as Buffer;
    size += buf.length;
    if (size > maxBodyBytes) throw invalid("body", "request body is too large");
    chunks.push(buf);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  if (text.trim() === "") return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw invalid("body", "request body is not valid JSON");
  }
}

export function send(res: ServerResponse, reply: Reply): void {
  for (const [k, v] of Object.entries(reply.headers ?? {})) res.setHeader(k, v);
  if (reply.cookies?.length) res.setHeader("Set-Cookie", reply.cookies);
  res.setHeader("Cache-Control", "no-store");
  if (reply.text !== undefined) {
    res.writeHead(reply.status, { "Content-Type": reply.contentType ?? "text/plain; charset=utf-8" });
    res.end(reply.text);
    return;
  }
  if (reply.body === undefined) {
    res.writeHead(reply.status);
    res.end();
    return;
  }
  res.writeHead(reply.status, { "Content-Type": reply.contentType ?? "application/json; charset=utf-8" });
  res.end(JSON.stringify(reply.body));
}

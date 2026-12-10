// Protocol error envelope: `{ error: { code, message, details } }`.
import type { components } from "../generated/schema.ts";

export type ErrorCode = components["schemas"]["ErrorCode"];

const statusOf: Record<ErrorCode, number> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  VALIDATION_FAILED: 400,
  INSUFFICIENT_BALANCE: 422,
  LIMIT_EXCEEDED: 422,
  PUSH_REQUIRED: 422,
  FEATURE_NOT_IN_PLAN: 403,
  QUOTA_EXCEEDED: 422,
  PROTOCOL_UNSUPPORTED: 400,
  RATE_LIMITED: 429,
  NOT_IMPLEMENTED: 501,
  INTERNAL: 500,
};

/** A request that fails with a protocol error. Thrown by services, rendered by the router. */
export class Failure extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details: Record<string, unknown>;

  constructor(code: ErrorCode, message: string, details: Record<string, unknown> = {}) {
    super(message);
    this.name = "Failure";
    this.code = code;
    this.status = statusOf[code];
    this.details = details;
  }

  envelope() {
    return { error: { code: this.code, message: this.message, details: this.details } };
  }
}

export const unauthenticated = (message = "no session") => new Failure("UNAUTHENTICATED", message);
export const forbidden = (message: string) => new Failure("FORBIDDEN", message);
export const notFound = (what: string) => new Failure("NOT_FOUND", `${what} not found`);
export const invalid = (field: string, message: string, details: Record<string, unknown> = {}) =>
  new Failure("VALIDATION_FAILED", message, { field, ...details });
export const quotaExceeded = (quota: string, limit: number) =>
  new Failure("QUOTA_EXCEEDED", `quota ${quota} exceeded`, { quota, limit });
export const featureNotInPlan = (feature: string) =>
  new Failure("FEATURE_NOT_IN_PLAN", `feature ${feature} is not in the plan`, { feature });
export const rateLimited = (retryAfterSeconds: number) =>
  new Failure("RATE_LIMITED", "too many requests", { retryAfterSeconds });
export const notImplemented = (operation: string) =>
  new Failure("NOT_IMPLEMENTED", `${operation} is not implemented by the mock server`, { operation });

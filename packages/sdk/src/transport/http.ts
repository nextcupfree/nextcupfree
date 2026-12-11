import type { components } from "../generated/schema.ts";

/** Error codes of the protocol error envelope, plus client-side NETWORK and UNKNOWN. */
export type ErrorCode = components["schemas"]["ErrorCode"] | "NETWORK" | "UNKNOWN" | (string & {});

/** A failed request: a protocol error envelope or a network failure. */
export class ProtocolError extends Error {
  readonly code: ErrorCode;
  /** HTTP status; 0 for network failures. */
  readonly status: number;
  readonly details: Record<string, unknown>;
  /** `X-Request-Id` of the failed response, for support and server logs. */
  readonly requestId: string | undefined;

  constructor(code: ErrorCode, status: number, message: string, details: Record<string, unknown> = {}, requestId?: string) {
    super(message);
    this.name = "ProtocolError";
    this.code = code;
    this.status = status;
    this.details = details;
    this.requestId = requestId;
  }
}

/** A language of the apps and of the texts the server writes (`ru`, `en`, `kk`, `uz`, `de`). */
export type Locale = components["schemas"]["Locale"];

export type TransportOptions = {
  /** Server API root, e.g. `https://api.example/api/v1`. */
  baseUrl: string;
  /** Injectable fetch (tests, cookie jars, server-side rendering). */
  fetch?: typeof fetch;
  /** Extra headers on every request. */
  headers?: Record<string, string>;
  /** Retries of a mutation after a network error or 5xx (default 2). */
  retries?: number;
  /** Delay before the first retry; doubles each time (default 300 ms). */
  retryDelayMs?: number;
  /** Idempotency key generator (default: crypto.randomUUID). */
  newIdempotencyKey?: () => string;
  /**
   * The app's language, sent as `Accept-Language` on every request (the server writes
   * the guest recovery email in it). A getter is read on each request, so the app can
   * change language without a new client; `undefined` sends no header.
   */
  locale?: Locale | (() => Locale | undefined);
};

export type QueryValue = string | number | boolean | undefined;

export type RequestOptions = {
  body?: unknown;
  /** Body sent as is (an image upload); its `type` becomes `Content-Type`. Not combined with `body`. */
  rawBody?: Blob;
  query?: Record<string, QueryValue>;
  /**
   * `text` returns the body as a string (CSV export); `bytes` as a `Uint8Array` (an Apple Wallet pass);
   * `raw` returns a {@link RawResponse} and also accepts `304 Not Modified`. Default parses JSON.
   */
  responseType?: "json" | "text" | "bytes" | "raw";
  /** Extra headers of this request only (e.g. `Authorization` of the Apple Wallet web service). */
  headers?: Record<string, string>;
  signal?: AbortSignal;
  /** Called with the response headers of a successful request. */
  onHeaders?: (headers: Headers) => void;
  /**
   * Idempotency-Key of a mutation. Default: a new key per call. Pass the same key to
   * repeat a call whose outcome is unknown (e.g. a "Retry" after a network error).
   */
  idempotencyKey?: string;
};

export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/** A successful (or `304`) response read as bytes, with its status and headers. */
export type RawResponse = { status: number; headers: Headers; bytes: Uint8Array };

/** HTTP transport: JSON, error envelope, idempotent retries of mutations. */
export class Transport {
  readonly baseUrl: string;
  readonly fetch: typeof fetch;
  readonly headers: Record<string, string>;
  private readonly retries: number;
  private readonly retryDelayMs: number;
  private readonly newKey: () => string;
  private readonly locale: TransportOptions["locale"];

  constructor(opts: TransportOptions) {
    this.baseUrl = opts.baseUrl.replace(/\/+$/, "");
    this.fetch = opts.fetch ?? globalThis.fetch.bind(globalThis);
    this.headers = opts.headers ?? {};
    this.retries = opts.retries ?? 2;
    this.retryDelayMs = opts.retryDelayMs ?? 300;
    this.newKey = opts.newIdempotencyKey ?? (() => crypto.randomUUID());
    this.locale = opts.locale;
  }

  /** The extra headers plus `Accept-Language` of the current locale, for one request. */
  requestHeaders(): Record<string, string> {
    const locale = typeof this.locale === "function" ? this.locale() : this.locale;
    return locale === undefined ? { ...this.headers } : { ...this.headers, "Accept-Language": locale };
  }

  url(path: string, query?: Record<string, QueryValue>): string {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined) params.set(k, String(v));
    const qs = params.toString();
    return `${this.baseUrl}${path}${qs ? `?${qs}` : ""}`;
  }

  async request<T>(method: Method, path: string, opts: RequestOptions = {}): Promise<T> {
    const binary = opts.responseType === "bytes" || opts.responseType === "raw";
    const headers: Record<string, string> = { Accept: binary ? "*/*" : "application/json", ...this.requestHeaders(), ...opts.headers };
    let body: string | Blob | undefined;
    if (opts.rawBody !== undefined) {
      headers["Content-Type"] = opts.rawBody.type || "application/octet-stream";
      body = opts.rawBody;
    } else if (opts.body !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(opts.body);
    }
    const mutation = method !== "GET";
    if (mutation) headers["Idempotency-Key"] = opts.idempotencyKey ?? this.newKey();
    // Reads are safe to retry too; the key makes mutation retries safe.
    let delay = this.retryDelayMs;
    for (let attempt = 0; ; attempt++) {
      const last = attempt >= this.retries;
      let res: Response;
      try {
        const init: RequestInit = { method, headers, credentials: "include" };
        if (body !== undefined) init.body = body;
        if (opts.signal) init.signal = opts.signal;
        res = await this.fetch(this.url(path, opts.query), init);
      } catch (err) {
        if (opts.signal?.aborted) throw err;
        if (last) throw new ProtocolError("NETWORK", 0, err instanceof Error ? err.message : String(err));
        await sleep(delay);
        delay *= 2;
        continue;
      }
      // 501 NOT_IMPLEMENTED is permanent: retrying cannot help.
      if (res.status >= 500 && res.status !== 501 && !last) {
        await res.body?.cancel();
        await sleep(delay);
        delay *= 2;
        continue;
      }
      if (opts.responseType === "raw" && res.status === 304) {
        await res.body?.cancel();
        return { status: 304, headers: res.headers, bytes: new Uint8Array() } as T;
      }
      if (!res.ok) throw await toError(res);
      opts.onHeaders?.(res.headers);
      if (binary) {
        const bytes = new Uint8Array(await res.arrayBuffer());
        return (opts.responseType === "raw" ? { status: res.status, headers: res.headers, bytes } : bytes) as T;
      }
      // 202 and 204 carry no body.
      const text = await res.text();
      if (opts.responseType === "text") return text as T;
      return (text === "" ? undefined : JSON.parse(text)) as T;
    }
  }
}

/** Reads the error envelope of a failed response. */
export async function toError(res: Response): Promise<ProtocolError> {
  const text = await res.text().catch(() => "");
  const requestId = res.headers.get("X-Request-Id") ?? undefined;
  try {
    const env = JSON.parse(text) as { error?: { code?: string; message?: string; details?: Record<string, unknown> } };
    if (env.error?.code) {
      return new ProtocolError(env.error.code, res.status, env.error.message ?? env.error.code, env.error.details ?? {}, requestId);
    }
  } catch {
    // not an envelope
  }
  return new ProtocolError(res.status >= 500 ? "INTERNAL" : "UNKNOWN", res.status, `HTTP ${res.status}`, {}, requestId);
}

function sleep(ms: number): Promise<void> {
  return ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve();
}

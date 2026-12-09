// Handler types shared by routes and the router.
import type { IncomingMessage, ServerResponse } from "node:http";
import type { App } from "../app.ts";
import type { OperationId } from "./contract.ts";

export type Ctx = {
  app: App;
  req: IncomingMessage;
  operationId: OperationId;
  params: Record<string, string>;
  query: Record<string, unknown>;
  body: unknown;
  /** Raw body of an operation with non-JSON request content (image upload), read up to the limit + 1 byte. */
  raw?: { contentType: string | undefined; bytes: Uint8Array };
  cookies: Record<string, string>;
  requestId: string;
  /** Request `Origin` header, if any. */
  origin: string | undefined;
  /** Whether cookies should carry `Secure` (request came over https). */
  secure: boolean;
};

export type Reply = {
  status: number;
  /** JSON body. */
  body?: unknown;
  /** Raw text body (with `contentType`). */
  text?: string;
  /** Binary body (with `contentType`), e.g. an image. */
  bytes?: Uint8Array;
  contentType?: string;
  headers?: Record<string, string>;
  cookies?: string[];
  /** Builds the answer to an Idempotency-Key replay instead of the stored one (e.g. new one-time tokens). */
  replay?: () => Reply;
};

/** A streaming response (SSE): the handler writes to the raw response itself. */
export type StreamReply = { stream: (res: ServerResponse) => void };

export type Handler = (ctx: Ctx) => Reply | StreamReply | Promise<Reply | StreamReply>;
export type Handlers = Partial<Record<OperationId, Handler>>;

export const ok = (body: unknown): Reply => ({ status: 200, body });
export const noContent = (cookies?: string[]): Reply => (cookies ? { status: 204, cookies } : { status: 204 });
export const accepted = (): Reply => ({ status: 202 });

export function isStream(r: Reply | StreamReply): r is StreamReply {
  return "stream" in r;
}

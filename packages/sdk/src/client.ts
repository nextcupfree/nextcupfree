import { auth } from "./resources/auth.ts";
import { commands } from "./resources/commands.ts";
import type { Context } from "./resources/context.ts";
import { entities, entitySchemas } from "./resources/entities.ts";
import { guest } from "./resources/guest.ts";
import { images } from "./resources/images.ts";
import { meta } from "./resources/meta.ts";
import { registers } from "./resources/registers.ts";
import { reports } from "./resources/reports.ts";
import { surveys } from "./resources/surveys.ts";
import { partners } from "./resources/partners.ts";
import { testSupport } from "./resources/test-support.ts";
import { walletApple } from "./resources/wallet-apple.ts";
import { Transport, type TransportOptions } from "./transport/http.ts";

export type * from "./resources/types.ts";
export type { EventsOptions } from "./resources/context.ts";
export type { ListOptions } from "./resources/entities.ts";

export type ClientOptions = TransportOptions & {
  /** Reconnect delay of event streams (default 1000 ms). */
  reconnectDelayMs?: number;
};

/** Creates a client of protocol v0.1: one method per operation, grouped by resource. */
export function createClient(opts: ClientOptions) {
  const ctx: Context = { t: new Transport(opts), reconnectDelayMs: opts.reconnectDelayMs };
  return {
    transport: ctx.t,
    meta: meta(ctx),
    guest: guest(ctx),
    auth: auth(ctx),
    registers: registers(ctx),
    entities: entities(ctx),
    entitySchemas: entitySchemas(ctx),
    commands: commands(ctx),
    reports: reports(ctx),
    surveys: surveys(ctx),
    partners: partners(ctx),
    images: images(ctx),
    walletApple: walletApple(ctx),
    testSupport: testSupport(ctx),
  };
}

export type Client = ReturnType<typeof createClient>;

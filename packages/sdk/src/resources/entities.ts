import type { CommandOptions } from "./commands.ts";
import { type Context, enc } from "./context.ts";
import type { Body, Ok, Schemas } from "./types.ts";

export type ListOptions = {
  /** Report-language filters; sent JSON-encoded. */
  filter?: Schemas["QueryFilter"][];
  cursor?: string;
  limit?: number;
};

/** Entity CRUD over `/entities/{kind}`; custom kinds are `x-<name>`. */
export function entities({ t }: Context) {
  const path = (kind: string, id?: string) => `/entities/${enc(kind)}${id === undefined ? "" : `/${enc(id)}`}`;
  const key = (o: CommandOptions) => (o.idempotencyKey ? { idempotencyKey: o.idempotencyKey } : {});
  return {
    /** One page, oldest first; pass `nextCursor` to continue. */
    list: (kind: string, o: ListOptions = {}): Promise<Ok<"listEntities">> =>
      t.request("GET", path(kind), {
        query: { filter: o.filter && JSON.stringify(o.filter), cursor: o.cursor, limit: o.limit },
      }),
    /** Mutations take `idempotencyKey` to repeat a call whose outcome is unknown; default: a new key per call. */
    create: (kind: string, input: Body<"createEntity">, o: CommandOptions = {}): Promise<Ok<"createEntity">> =>
      t.request("POST", path(kind), { body: input, ...key(o) }),
    get: (kind: string, id: string): Promise<Ok<"getEntity">> => t.request("GET", path(kind, id)),
    update: (kind: string, id: string, input: Body<"updateEntity">, o: CommandOptions = {}): Promise<Ok<"updateEntity">> =>
      t.request("PATCH", path(kind, id), { body: input, ...key(o) }),
    delete: (kind: string, id: string, o: CommandOptions = {}): Promise<void> => t.request("DELETE", path(kind, id), key(o)),
    /** JSON Merge Patch of one attrs scope, validated against the entity schema. */
    patchAttrs: (kind: string, id: string, input: Body<"patchEntityAttrs">, o: CommandOptions = {}): Promise<Ok<"patchEntityAttrs">> =>
      t.request("PATCH", `${path(kind, id)}/attrs`, { body: input, ...key(o) }),
  };
}

/** JSON Schemas of attrs scopes per entity kind. */
export function entitySchemas({ t }: Context) {
  const path = (kind: string) => `/entity-schemas/${enc(kind)}`;
  return {
    get: (kind: string): Promise<Ok<"getEntitySchema">> => t.request("GET", path(kind)),
    put: (kind: string, input: Body<"putEntitySchema">): Promise<Ok<"putEntitySchema">> =>
      t.request("PUT", path(kind), { body: input }),
    delete: (kind: string): Promise<void> => t.request("DELETE", path(kind)),
  };
}

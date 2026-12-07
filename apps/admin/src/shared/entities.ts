// Typed access to the generic entity CRUD: the protocol's `Entity` is an untyped union,
// so each call names the kind and the shape it returns.
import type { Client } from "@nextcupfree/sdk";
import type { QueryFilter } from "./types.ts";

export type ListAllOptions = {
  filter?: QueryFilter[];
  /** Page size, 1–200. */
  pageSize?: number;
  /** Stop after this many items (`truncated` tells the caller). */
  max?: number;
};

export type ListAllResult<T> = { items: T[]; truncated: boolean };

/** Every page of `GET /entities/{kind}` (oldest first), up to `max` items. */
export async function listAll<T>(sdk: Client, kind: string, { filter, pageSize = 200, max = 1000 }: ListAllOptions = {}): Promise<ListAllResult<T>> {
  const items: T[] = [];
  let cursor: string | undefined;
  do {
    const page = await sdk.entities.list(kind, { ...(filter ? { filter } : {}), ...(cursor ? { cursor } : {}), limit: pageSize });
    items.push(...(page.items as T[]));
    cursor = page.nextCursor;
    if (items.length >= max) return { items: items.slice(0, max), truncated: cursor !== undefined || items.length > max };
  } while (cursor);
  return { items, truncated: false };
}

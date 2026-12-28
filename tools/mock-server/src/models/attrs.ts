// Attrs scopes: who reads and writes which scope (docs/protocol.md, "Attrs и права").
import { utf8 } from "../platform/bytes.ts";
import { Failure, forbidden, quotaExceeded } from "../platform/errors.ts";
import type { Attrs, Scope, ScopeData } from "../store/store.ts";

/** Who looks at an entity: the guest (own Customer or public data), a Cashier or the Owner. */
export type Viewer = "guest" | "cashier" | "owner";

export const scopes: readonly Scope[] = ["client", "staff", "owner", "public"];

const readable: Record<Viewer, readonly Scope[]> = {
  guest: ["client", "public"],
  cashier: ["client", "staff", "public"],
  owner: ["client", "staff", "owner", "public"],
};

const writable: Record<Viewer, readonly Scope[]> = {
  guest: ["client"],
  cashier: ["staff"],
  owner: ["staff", "owner", "public"],
};

export function canRead(viewer: Viewer, scope: Scope): boolean {
  return readable[viewer].includes(scope);
}

export function assertCanWrite(viewer: Viewer, scope: Scope): void {
  if (!writable[viewer].includes(scope)) throw forbidden(`${viewer} may not write attrs scope ${scope}`);
}

/** Attrs limited to the scopes the viewer may read; empty scopes are omitted. */
export function visibleAttrs(attrs: Attrs, viewer: Viewer): Attrs {
  const out: Attrs = {};
  for (const scope of readable[viewer]) {
    const data = attrs[scope];
    if (data && Object.keys(data).length > 0) out[scope] = structuredClone(data);
  }
  return out;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** JSON Merge Patch (RFC 7396). */
export function mergePatch(target: unknown, patch: unknown): unknown {
  if (!isObject(patch)) return structuredClone(patch);
  const out: Record<string, unknown> = isObject(target) ? structuredClone(target) : {};
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete out[key];
    else out[key] = mergePatch(out[key], value);
  }
  return out;
}

export function scopeBytes(data: ScopeData | undefined): number {
  return data ? utf8(JSON.stringify(data)).length : 0;
}

/** Throws QUOTA_EXCEEDED when a scope is larger than `attrs.maxBytes`. */
export function checkScopeSize(data: ScopeData, maxBytes: number | undefined): void {
  if (maxBytes === undefined) return;
  if (scopeBytes(data) > maxBytes) throw quotaExceeded("attrs.maxBytes", maxBytes);
}

export function isScope(value: string): value is Scope {
  return (scopes as readonly string[]).includes(value);
}

export function assertScopeData(value: unknown, field: string): asserts value is ScopeData {
  if (!isObject(value)) throw new Failure("VALIDATION_FAILED", `${field} must be an object`, { field });
}

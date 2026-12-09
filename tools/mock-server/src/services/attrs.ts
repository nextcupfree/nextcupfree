// Writing attrs: merge patch within one scope, registered entity schema, attrs.maxBytes.
import type { ValidateFunction } from "ajv";
import type { App } from "../app.ts";
import { assertCanWrite, assertScopeData, checkScopeSize, isScope, mergePatch, type Viewer } from "../models/attrs.ts";
import { effectivePlan, quotaOf } from "../models/plan.ts";
import { createAttrsAjv, fieldOf } from "../platform/contract.ts";
import { invalid } from "../platform/errors.ts";
import { logger } from "../platform/log.ts";
import type { Attrs, Scope, ScopeData } from "../store/store.ts";

const log = logger("attrs");
const ajv = createAttrsAjv();
const compiled = new WeakMap<object, ValidateFunction>();

export const schemaKey = (businessId: string, kind: string) => `${businessId}:${kind}`;

/** Compiles a registered scope schema; throws VALIDATION_FAILED for an invalid schema. */
export function compileScopeSchema(schema: Record<string, unknown>, field: string): ValidateFunction {
  let fn = compiled.get(schema);
  if (fn) return fn;
  try {
    fn = ajv.compile(schema);
  } catch (err) {
    throw invalid(field, `invalid JSON Schema: ${err instanceof Error ? err.message : String(err)}`);
  }
  compiled.set(schema, fn);
  return fn;
}

function validateAgainstSchema(app: App, businessId: string, kind: string, scope: Scope, data: ScopeData): void {
  const schema = app.store.entitySchemas.get(schemaKey(businessId, kind))?.scopes[scope];
  if (!schema) return;
  const fn = compileScopeSchema(schema, `scopes.${scope}`);
  if (!fn(data)) {
    const field = fieldOf(fn.errors?.[0], `attrs.${scope}`);
    log.debug("schema rejected attrs", { kind, scope, field });
    throw invalid(field, `${field}: ${fn.errors?.[0]?.message ?? "invalid"}`);
  }
}

function maxBytes(app: App, businessId: string): number | undefined {
  const business = app.store.businesses.get(businessId);
  return business ? quotaOf(effectivePlan(business, app.clock.now()), "attrs.maxBytes") : undefined;
}

/** Applies a JSON Merge Patch to one scope of `attrs` (in place) after all checks. */
export function patchScope(app: App, businessId: string, kind: string, attrs: Attrs, viewer: Viewer, scope: Scope, patch: unknown): void {
  assertCanWrite(viewer, scope);
  assertScopeData(patch, "patch");
  const merged = mergePatch(attrs[scope] ?? {}, patch) as ScopeData;
  validateAgainstSchema(app, businessId, kind, scope, merged);
  checkScopeSize(merged, maxBytes(app, businessId));
  if (Object.keys(merged).length === 0) delete attrs[scope];
  else attrs[scope] = merged;
  log.info("attrs patched", { kind, scope, viewer, keys: Object.keys(merged).length });
}

/** Attrs given on creation: every scope must be writable by the viewer, fit its schema and the size quota. */
export function initialAttrs(app: App, businessId: string, kind: string, viewer: Viewer, input: unknown): Attrs {
  const attrs: Attrs = {};
  if (input === undefined) return attrs;
  assertScopeData(input, "attrs");
  for (const [scope, data] of Object.entries(input)) {
    if (!isScope(scope)) throw invalid(`attrs.${scope}`, `unknown attrs scope ${scope}`);
    assertScopeData(data, `attrs.${scope}`);
    patchScope(app, businessId, kind, attrs, viewer, scope, data);
  }
  return attrs;
}

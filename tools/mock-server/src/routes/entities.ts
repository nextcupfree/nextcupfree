import { visibleAttrs } from "../models/attrs.ts";
import { forbidden, notFound } from "../platform/errors.ts";
import { type Handlers, noContent, ok } from "../platform/http.ts";
import type { S } from "../store/store.ts";
import { ownerOf, staffOf } from "../services/access.ts";
import { compileScopeSchema, patchScope, schemaKey } from "../services/attrs.ts";
import { attrsOf, createEntity, deleteEntity, findEntity, getEntity, listEntities, updateEntity } from "../services/entities.ts";
import { applyFilters, page, parseFilters } from "../services/filter.ts";

const iso = (ms: number) => new Date(ms).toISOString();

export const entityHandlers: Handlers = {
  listEntities: (ctx) => {
    const caller = staffOf(ctx);
    const filters = parseFilters(ctx.app, ctx.query["filter"] as string | undefined);
    const items = applyFilters(ctx.app, listEntities(ctx.app, caller, ctx.params["kind"] ?? ""), filters);
    return ok(page(items, ctx.query["cursor"] as string | undefined, (ctx.query["limit"] as number | undefined) ?? 50));
  },
  getEntity: (ctx) => ok(getEntity(ctx.app, staffOf(ctx), ctx.params["kind"] ?? "", ctx.params["id"] ?? "")),
  createEntity: (ctx) => ok(createEntity(ctx.app, staffOf(ctx), ctx.params["kind"] ?? "", ctx.body)),
  updateEntity: (ctx) => ok(updateEntity(ctx.app, staffOf(ctx), ctx.params["kind"] ?? "", ctx.params["id"] ?? "", ctx.body)),
  deleteEntity: (ctx) => {
    deleteEntity(ctx.app, staffOf(ctx), ctx.params["kind"] ?? "", ctx.params["id"] ?? "");
    return noContent();
  },
  patchEntityAttrs: (ctx) => {
    const caller = staffOf(ctx);
    const kind = ctx.params["kind"] ?? "";
    const id = ctx.params["id"] ?? "";
    const input = ctx.body as S["AttrsPatch"];
    const { k } = findEntity(ctx.app, caller, kind, id);
    if (!k.hasAttrs) throw forbidden(`${kind} has no attrs`);
    if (input.scope === "client") throw forbidden("the client scope is written only by the guest");
    const { attrs, touch } = attrsOf(ctx.app, kind, id);
    patchScope(ctx.app, caller.business.id, kind, attrs, caller.viewer, input.scope, input.patch);
    touch();
    return ok(visibleAttrs(attrs, caller.viewer));
  },
  getEntitySchema: (ctx) => {
    const caller = staffOf(ctx);
    const kind = ctx.params["kind"] ?? "";
    const rec = ctx.app.store.entitySchemas.get(schemaKey(caller.business.id, kind));
    if (!rec) throw notFound("entity schema");
    return ok({ kind, scopes: rec.scopes, updatedAt: iso(rec.updatedAt) });
  },
  putEntitySchema: (ctx) => {
    const caller = ownerOf(ctx);
    const kind = ctx.params["kind"] ?? "";
    const input = ctx.body as S["EntitySchemaInput"];
    for (const [scope, schema] of Object.entries(input.scopes)) compileScopeSchema(schema, `scopes.${scope}`);
    const rec = { businessId: caller.business.id, kind, scopes: structuredClone(input.scopes), updatedAt: ctx.app.clock.now() };
    ctx.app.store.entitySchemas.set(schemaKey(caller.business.id, kind), rec);
    return ok({ kind, scopes: rec.scopes, updatedAt: iso(rec.updatedAt) });
  },
  deleteEntitySchema: (ctx) => {
    const caller = ownerOf(ctx);
    const key = schemaKey(caller.business.id, ctx.params["kind"] ?? "");
    if (!ctx.app.store.entitySchemas.delete(key)) throw notFound("entity schema");
    return noContent();
  },
};

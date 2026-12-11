import { beforeEach, describe, expect, it } from "vitest";
import { advance, exampleProgram, loc, refusal, scanIn, skipIfNotImplemented, world, type World } from "../support.ts";

type Item = { id: string; [k: string]: unknown };

describe("entities", () => {
  let w: World;
  beforeEach(async () => {
    w = await world();
  });

  it("names the Locations and Registers of a test business in creation order", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const names = async (owner: typeof w.ownerA, kind: "location" | "register", ids: string[]) =>
        Promise.all(ids.map(async (id) => ((await owner.client.entities.get(kind, id)) as Item)["name"]));
      expect(await names(w.ownerA, "location", w.a.locations.map((l) => l.locationId))).toEqual(["Location 1", "Location 2"]);
      expect(await names(w.ownerA, "register", w.a.locations.map((l) => l.registerId))).toEqual(["Register 1", "Register 2"]);
      expect(await names(w.ownerB, "register", w.b.locations.map((l) => l.registerId))).toEqual(["Register 1"]);
    }));

  it("round-trips custom x-* entities", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const created = (await w.ownerA.client.entities.create("x-menu", { attrs: { public: { items: ["латте"] }, owner: { cost: 90 } } })) as Item;
      expect(created.id).toBeTruthy();
      expect(await w.ownerA.client.entities.get("x-menu", created.id)).toMatchObject({ id: created.id, attrs: { public: { items: ["латте"] }, owner: { cost: 90 } } });
      const cashierView = (await w.cashierA.client.entities.get("x-menu", created.id)) as Item;
      expect(cashierView["attrs"]).toEqual({ public: { items: ["латте"] } });
      await w.ownerA.client.entities.patchAttrs("x-menu", created.id, { scope: "public", patch: { items: ["латте", "раф"] } });
      expect((await w.ownerA.client.entities.list("x-menu")).items).toMatchObject([{ id: created.id, attrs: { public: { items: ["латте", "раф"] } } }]);
      await w.ownerA.client.entities.delete("x-menu", created.id);
      expect(await refusal(ctx, () => w.ownerA.client.entities.get("x-menu", created.id))).toMatchObject({ code: "NOT_FOUND" });
    }));

  it("creates only the allowed kinds", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      for (const kind of ["business", "staff", "customer", "operation"]) {
        expect(await refusal(ctx, () => w.ownerA.client.entities.create(kind, { attrs: {} } as never)), kind).toMatchObject({ code: "FORBIDDEN" });
      }
      expect(await refusal(ctx, () => w.ownerA.client.entities.create("location", { name: "" } as never))).toMatchObject({ code: "VALIDATION_FAILED" });
    }));

  it("creates segments and draft broadcasts but not redemptions", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      expect(await refusal(ctx, () => w.ownerA.client.entities.create("redemption", { attrs: {} } as never))).toMatchObject({ code: "FORBIDDEN" });
      const segment = (await w.ownerA.client.entities.create("segment", { name: "Все", query: { dataset: "customers" } } as never)) as Item;
      const broadcast = await w.ownerA.client.entities.create("broadcast", { title: "Привет", body: "Новое меню", segmentId: segment.id } as never);
      expect(broadcast).toMatchObject({ status: "draft", segmentId: segment.id });
      expect(await refusal(ctx, () => w.cashierA.client.entities.list("segment"))).toMatchObject({ code: "FORBIDDEN" });
    }));

  it("validates segment queries and keeps segments that broadcasts use", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const create = (query: unknown) => w.ownerA.client.entities.create("segment", { name: "Сегмент", query } as never);
      expect(await refusal(ctx, () => create({ dataset: "operations" }))).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "query.dataset" } });
      expect(await refusal(ctx, () => create({ dataset: "customers", filters: [{ field: "balances", op: "exists" }] }))).toMatchObject({
        code: "VALIDATION_FAILED",
        details: { field: "query.filters" },
      });
      const unused = (await create({ dataset: "customers", filters: [{ field: "lastSeenAt", op: "lt", value: "-30d" }] })) as Item;
      await w.ownerA.client.entities.delete("segment", unused.id);
      const used = (await create({ dataset: "customers" })) as Item;
      await w.ownerA.client.entities.create("broadcast", { title: "Привет", body: "Новое меню", segmentId: used.id } as never);
      expect(await refusal(ctx, () => w.ownerA.client.entities.delete("segment", used.id))).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "id" } });
      expect(await refusal(ctx, () => w.ownerB.client.entities.get("segment", used.id))).toMatchObject({ code: "NOT_FOUND" });
    }));

  it("edits draft broadcasts and cancels them only with a lone status", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const segment = (await w.ownerA.client.entities.create("segment", { name: "Все", query: { dataset: "customers" } } as never)) as Item;
      const b = (await w.ownerA.client.entities.create("broadcast", {
        title: "Привет",
        body: "Новое меню",
        segmentId: segment.id,
        scheduledAt: "2030-01-01T09:00:00Z",
      } as never)) as Item;
      const cleared = (await w.ownerA.client.entities.update("broadcast", b.id, { scheduledAt: null, title: "Здравствуйте" } as never)) as Item;
      expect(cleared).toMatchObject({ title: "Здравствуйте", status: "draft" });
      expect(cleared["scheduledAt"]).toBeUndefined();
      expect(await refusal(ctx, () => w.ownerA.client.entities.update("broadcast", b.id, { status: "cancelled", title: "Нет" } as never))).toMatchObject({
        code: "VALIDATION_FAILED",
      });
      expect(await w.ownerA.client.entities.update("broadcast", b.id, { status: "cancelled" } as never)).toMatchObject({ status: "cancelled" });
      expect(await refusal(ctx, () => w.ownerA.client.entities.update("broadcast", b.id, { title: "Снова" } as never))).toMatchObject({
        code: "VALIDATION_FAILED",
        details: { field: "status" },
      });
      expect(await refusal(ctx, () => w.cashierA.client.entities.get("broadcast", b.id))).toMatchObject({ code: "FORBIDDEN" });
    }));

  it("accepts only IANA time zones for Locations", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const locationId = loc(w.a, 0).locationId;
      expect(await refusal(ctx, () => w.ownerA.client.entities.update("location", locationId, { timezone: "Mars/Olympus" }))).toMatchObject({
        code: "VALIDATION_FAILED",
        details: { field: "timezone" },
      });
      expect(await w.ownerA.client.entities.update("location", locationId, { timezone: "Asia/Vladivostok" })).toMatchObject({ timezone: "Asia/Vladivostok" });
    }));

  it("keeps Location coordinates in range and clears them with null", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const created = await w.ownerA.client.entities.update("location", w.a.locations[0]?.locationId ?? "", { coordinates: { lat: 59.9386, lng: 30.3141 } });
      expect(created).toMatchObject({ coordinates: { lat: 59.9386, lng: 30.3141 } });
      expect(await w.ownerA.client.entities.get("location", created.id)).toMatchObject({ coordinates: { lat: 59.9386, lng: 30.3141 } });
      for (const coordinates of [{ lat: 90.5, lng: 0 }, { lat: 0, lng: -180.5 }]) {
        expect(await refusal(ctx, () => w.ownerA.client.entities.update("location", created.id, { coordinates }))).toMatchObject({
          code: "VALIDATION_FAILED",
          details: { field: "coordinates", reason: "range" },
        });
      }
      expect(await w.ownerA.client.entities.update("location", created.id, { coordinates: { lat: -90, lng: 180 } })).toMatchObject({ coordinates: { lat: -90, lng: 180 } });
      const cleared = await w.ownerA.client.entities.update("location", created.id, { coordinates: null });
      expect((cleared as { coordinates?: unknown }).coordinates).toBeUndefined();
    }));

  it("keeps operations and redemptions read-only", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const cid = await scanIn(w.a, w.guest);
      const { operation } = await w.ownerA.client.commands.accrualCreate({ customerId: cid, programId: w.a.programId, counter: "stamps", amount: 1 });
      expect(await refusal(ctx, () => w.ownerA.client.entities.update("operation", operation.id, { amount: 5 } as never))).toMatchObject({ code: "FORBIDDEN" });
      expect(await refusal(ctx, () => w.ownerA.client.entities.delete("operation", operation.id))).toMatchObject({ code: "FORBIDDEN" });
      expect(await refusal(ctx, () => w.ownerA.client.entities.patchAttrs("operation", operation.id, { scope: "owner", patch: { x: 1 } }))).toMatchObject({
        code: "FORBIDDEN",
      });
      expect(await w.ownerA.client.entities.get("operation", operation.id)).toMatchObject({ id: operation.id, kind: "accrual", amount: 1 });
    }));

  it("isolates businesses", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const locationId = loc(w.a, 0).locationId;
      const cid = await scanIn(w.a, w.guest);
      expect(await refusal(ctx, () => w.ownerB.client.entities.get("location", locationId))).toMatchObject({ code: "NOT_FOUND", status: 404 });
      expect(await refusal(ctx, () => w.ownerB.client.entities.get("customer", cid))).toMatchObject({ code: "NOT_FOUND" });
      expect(await refusal(ctx, () => w.ownerB.client.entities.update("location", locationId, { name: "Чужая" }))).toMatchObject({ code: "NOT_FOUND" });
      expect(await refusal(ctx, () => w.ownerB.client.entities.delete("location", locationId))).toMatchObject({ code: "NOT_FOUND" });
      expect((await w.ownerB.client.entities.list("customer")).items).toEqual([]);
      expect(await refusal(ctx, () => w.guest.client.entities.list("location"))).toMatchObject({ code: "UNAUTHENTICATED" });
    }));

  it("limits a Cashier to reading what their locations need", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const locations = (await w.cashierA.client.entities.list("location")).items as Item[];
      expect(locations.map((l) => l.id)).toEqual([loc(w.a, 0).locationId]);
      const registers = (await w.cashierA.client.entities.list("register")).items as Item[];
      expect(registers.map((r) => r.id)).toEqual([loc(w.a, 0).registerId]);
      expect((await w.cashierA.client.entities.list("program")).items).toHaveLength(1);

      expect(await refusal(ctx, () => w.cashierA.client.entities.create("x-menu", { attrs: {} }))).toMatchObject({ code: "FORBIDDEN" });
      expect(await refusal(ctx, () => w.cashierA.client.entities.update("location", loc(w.a, 0).locationId, { name: "x" }))).toMatchObject({ code: "FORBIDDEN" });
      const other = await refusal(ctx, () => w.cashierA.client.entities.get("register", loc(w.a, 1).registerId));
      expect(["FORBIDDEN", "NOT_FOUND"]).toContain(other.code);
    }));

  it("lets the Owner manage staff and a Cashier read only themselves", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const ownerId = (await w.ownerA.client.auth.session()).staff.id;
      const cashierId = (await w.cashierA.client.auth.session()).staff.id;
      const staff = (await w.ownerA.client.entities.list("staff")).items as Item[];
      expect(staff.map((s) => s.id).sort()).toEqual([ownerId, cashierId].sort());

      expect(await refusal(ctx, () => w.cashierA.client.entities.list("staff"))).toMatchObject({ code: "FORBIDDEN" });
      expect(await w.cashierA.client.entities.get("staff", cashierId)).toMatchObject({ id: cashierId, role: "cashier" });
      const other = await refusal(ctx, () => w.cashierA.client.entities.get("staff", ownerId));
      expect(["FORBIDDEN", "NOT_FOUND"]).toContain(other.code);

      const moved = { displayName: "Касса 2", locationIds: [loc(w.a, 1).locationId] };
      expect(await w.ownerA.client.entities.update("staff", cashierId, moved)).toMatchObject({ id: cashierId, ...moved });
      expect(await refusal(ctx, () => w.ownerA.client.entities.update("staff", cashierId, { locationIds: [loc(w.b, 0).locationId] }))).toMatchObject({
        code: "NOT_FOUND",
      });
      expect(await refusal(ctx, () => w.ownerA.client.entities.update("staff", ownerId, { role: "cashier" }))).toMatchObject({ code: "VALIDATION_FAILED" });
      expect(await refusal(ctx, () => w.ownerA.client.entities.delete("staff", ownerId))).toMatchObject({ code: "FORBIDDEN" });
      expect(await refusal(ctx, () => w.ownerB.client.entities.delete("staff", cashierId))).toMatchObject({ code: "NOT_FOUND" });

      await w.ownerA.client.entities.delete("staff", cashierId);
      expect(await refusal(ctx, () => w.ownerA.client.entities.get("staff", cashierId))).toMatchObject({ code: "NOT_FOUND" });
      expect(((await w.ownerA.client.entities.list("staff")).items as Item[]).map((s) => s.id)).toEqual([ownerId]);
    }));

  it("returns a Cashier and a Program to all Locations with null and refuses empty lists", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const cashierId = (await w.cashierA.client.auth.session()).staff.id;
      const elsewhere = loc(w.a, 1);
      const before = await refusal(ctx, () => w.cashierA.client.entities.get("register", elsewhere.registerId));
      expect(["FORBIDDEN", "NOT_FOUND"]).toContain(before.code);
      expect(await refusal(ctx, () => w.ownerA.client.entities.update("staff", cashierId, { locationIds: [] }))).toMatchObject({
        code: "VALIDATION_FAILED",
        details: { field: "locationIds" },
      });
      expect(await w.ownerA.client.entities.update("staff", cashierId, { displayName: "Касса" })).toMatchObject({ locationIds: [loc(w.a, 0).locationId] });
      const all = (await w.ownerA.client.entities.update("staff", cashierId, { locationIds: null })) as Item;
      expect(all["locationIds"]).toBeUndefined();
      expect((await w.cashierA.client.auth.session()).staff.locationIds).toBeUndefined();
      await expect(w.cashierA.client.entities.get("register", elsewhere.registerId)).resolves.toMatchObject({ id: elsewhere.registerId });

      expect(await refusal(ctx, () => w.ownerA.client.entities.create("program", { ...exampleProgram(), active: false, locationIds: [] } as never))).toMatchObject({
        code: "VALIDATION_FAILED",
        details: { field: "locationIds" },
      });
      const programId = w.a.programId;
      await w.ownerA.client.entities.update("program", programId, { locationIds: [elsewhere.locationId] });
      const scanHere = async () => (await w.guest.client.guest.scan({ registerCode: loc(w.a, 0).registerCode })).programs.map((p) => p.id);
      expect(await scanHere()).not.toContain(programId);
      expect(await refusal(ctx, () => w.ownerA.client.entities.update("program", programId, { locationIds: [] }))).toMatchObject({
        code: "VALIDATION_FAILED",
        details: { field: "locationIds" },
      });
      expect(await w.ownerA.client.entities.get("program", programId)).toMatchObject({ locationIds: [elsewhere.locationId] });
      const everywhere = (await w.ownerA.client.entities.update("program", programId, { locationIds: null })) as Item;
      expect(everywhere["locationIds"]).toBeUndefined();
      expect(await scanHere()).toContain(programId);
    }));

  it("applies a Program back on all Locations at a Location created afterwards", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      w = await world(exampleProgram(), { planA: { quotas: { "locations.max": 5, "registers.max": 5 } } });
      const programId = w.a.programId;
      await w.ownerA.client.entities.update("program", programId, { locationIds: [loc(w.a, 0).locationId] });
      await w.ownerA.client.entities.update("program", programId, { locationIds: null });
      const later = (await w.ownerA.client.entities.create("location", { name: "Новая точка" })) as Item;
      const register = (await w.ownerA.client.entities.create("register", { locationId: later["id"] as string, name: "Касса новой точки" })) as Item;
      const { programs } = await w.guest.client.guest.scan({ registerCode: register["code"] as string });
      expect(programs.map((p) => p.id)).toContain(programId);
    }));

  it("updates the business, locations and registers", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const business = (await w.ownerA.client.entities.list("business")).items as Item[];
      expect(business.map((b) => b.id)).toEqual([w.a.businessId]);
      expect(await w.ownerA.client.entities.update("business", w.a.businessId, { name: "Кофейня A+" })).toMatchObject({ name: "Кофейня A+" });
      expect(await refusal(ctx, () => w.ownerB.client.entities.update("business", w.a.businessId, { name: "Чужая" }))).toMatchObject({ code: "NOT_FOUND" });

      const { locationId, registerId, registerCode } = loc(w.a, 0);
      const target = loc(w.a, 1).locationId;
      expect(await w.ownerA.client.entities.update("location", locationId, { name: "Центр", address: "Тверская, 1" })).toMatchObject({
        id: locationId, name: "Центр", address: "Тверская, 1",
      });
      expect(await w.ownerA.client.entities.update("register", registerId, { name: "Окно", locationId: target })).toMatchObject({
        id: registerId, name: "Окно", locationId: target,
      });
      expect(await refusal(ctx, () => w.ownerA.client.entities.update("register", registerId, { locationId: loc(w.b, 0).locationId }))).toMatchObject({
        code: "NOT_FOUND",
      });
      expect(await refusal(ctx, () => w.ownerA.client.entities.update("program", w.a.programId, { locationIds: [loc(w.b, 0).locationId] }))).toMatchObject({
        code: "NOT_FOUND",
      });

      const renewed = (await w.ownerA.client.entities.update("register", registerId, { regenerateCode: true })) as Item;
      expect(renewed["code"]).toEqual(expect.any(String));
      expect(renewed["code"]).not.toBe(registerCode);
      expect(await refusal(ctx, () => w.guest.client.guest.scan({ registerCode }))).toMatchObject({ code: "NOT_FOUND" });
      await expect(w.guest.client.guest.scan({ registerCode: renewed["code"] as string })).resolves.toBeDefined();
    }));

  it("pages lists oldest first and filters them", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const ids: string[] = [];
      for (let i = 0; i < 5; i++) {
        ids.push(((await w.ownerA.client.entities.create("x-item", { attrs: { public: { n: i } } })) as Item).id);
        await advance(1);
      }
      const seen: string[] = [];
      let cursor: string | undefined;
      let pages = 0;
      do {
        const page = await w.ownerA.client.entities.list("x-item", { limit: 2, ...(cursor ? { cursor } : {}) });
        expect(page.items.length).toBeLessThanOrEqual(2);
        seen.push(...(page.items as Item[]).map((i) => i.id));
        cursor = page.nextCursor;
        pages++;
      } while (cursor && pages < 10);
      expect(seen).toEqual(ids);
      expect(pages).toBe(3);

      const filtered = await w.ownerA.client.entities.list("x-item", { filter: [{ field: "attrs.public.n", op: "gte", value: 3 }] });
      expect((filtered.items as Item[]).map((i) => i.id)).toEqual(ids.slice(3));
      const recent = await w.ownerA.client.entities.list("x-item", { filter: [{ field: "createdAt", op: "gte", value: "-1d" }] });
      expect(recent.items).toHaveLength(5);
    }));

  it("archives a location with history and keeps its operations", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const { locationId } = loc(w.a, 1);
      const cid = await scanIn(w.a, w.guest, 1);
      await w.ownerA.client.commands.accrualCreate({ customerId: cid, programId: w.a.programId, counter: "stamps", amount: 1, registerId: loc(w.a, 1).registerId });
      await w.ownerA.client.entities.delete("location", locationId);
      const locations = (await w.ownerA.client.entities.list("location")).items as Item[];
      expect(locations.map((l) => l.id)).not.toContain(locationId);
      expect((await w.ownerA.client.entities.list("operation", { filter: [{ field: "customerId", op: "eq", value: cid }] })).items.length).toBeGreaterThanOrEqual(1);
      expect((await w.guest.client.guest.cards()).cards[0]?.customer.balances[w.a.programId]?.["stamps"]).toBeGreaterThanOrEqual(1);
    }));

  it("deactivates a deleted program and keeps balances", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const cid = await scanIn(w.a, w.guest);
      await w.ownerA.client.commands.accrualCreate({ customerId: cid, programId: w.a.programId, counter: "stamps", amount: 2 });
      await w.ownerA.client.entities.delete("program", w.a.programId);
      expect(await w.ownerA.client.entities.get("program", w.a.programId)).toMatchObject({ id: w.a.programId, active: false });
      expect(await w.ownerA.client.entities.get("customer", cid)).toMatchObject({ balances: { [w.a.programId]: { stamps: 2 } } });
    }));
});

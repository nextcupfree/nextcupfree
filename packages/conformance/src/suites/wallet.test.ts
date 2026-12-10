// Wallet passes: Apple Wallet and Google Wallet (docs/protocol.md «Карты в Wallet»).
import { beforeEach, describe, expect, it } from "vitest";
import type { WalletProviderId } from "@nextcupfree/sdk";
import {
  Actor,
  addWalletPass,
  advance,
  appleAuth,
  appleBalances,
  applePassOf,
  exampleProgram,
  googleJwtOf,
  lastSegment,
  loc,
  readApplePass,
  refusal,
  scanIn,
  serverUrl,
  skipIfNotImplemented,
  walletProviders,
  waitForWalletUpdate,
  walletUpdatesOf,
  world,
  type World,
  type WorldOptions,
} from "../support.ts";

describe("wallet passes", () => {
  let w: World;
  let providers: WalletProviderId[];

  const setup = async (opts: WorldOptions = {}) => {
    w = await world(exampleProgram(), opts);
  };
  beforeEach(async (ctx) => {
    await setup();
    providers = await walletProviders();
    if (providers.length === 0) ctx.skip("Wallet passes are off on this server: /meta has no walletProviders");
  });

  /** Skips a test that needs a provider the server has not enabled. */
  const need = (ctx: { skip: (note?: string) => never }, provider: WalletProviderId) => {
    if (!providers.includes(provider)) ctx.skip(`${provider} Wallet is off on this server`);
  };
  const accrue = (cid: string, amount: number) =>
    w.ownerA.client.commands.accrualCreate({ customerId: cid, programId: w.a.programId, counter: "stamps", amount });
  const adjust = (cid: string, amount: number) =>
    w.ownerA.client.commands.operationAdjust({ customerId: cid, programId: w.a.programId, counter: "stamps", amount, reason: "перенос" });
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  it("lists only known providers in /meta", () => {
    expect(providers.every((p) => p === "apple" || p === "google")).toBe(true);
  });

  it("refuses a pass to strangers, for a foreign Customer and for another business's Program", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const provider = providers[0] as WalletProviderId;
      const cid = await scanIn(w.a, w.guest);
      expect(await refusal(ctx, () => addWalletPass(new Actor("anonymous"), cid, w.a.programId, provider))).toMatchObject({ code: "UNAUTHENTICATED" });
      const other = new Actor("other guest");
      await scanIn(w.a, other);
      expect(await refusal(ctx, () => addWalletPass(other, cid, w.a.programId, provider))).toMatchObject({ code: "NOT_FOUND" });
      expect(await refusal(ctx, () => addWalletPass(w.guest, cid, w.b.programId, provider))).toMatchObject({
        code: "VALIDATION_FAILED",
        details: { field: "programId" },
      });
      expect(await refusal(ctx, () => addWalletPass(w.guest, cid, "prg_unknown", provider))).toMatchObject({
        code: "VALIDATION_FAILED",
        details: { field: "programId" },
      });
    }));

  describe("Apple", () => {
    it("returns the same pass on a repeat and the stored answer on a replay", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        need(ctx, "apple");
        const cid = await scanIn(w.a, w.guest);
        const first = await addWalletPass(w.guest, cid, w.a.programId, "apple", "wallet-apple-0001");
        expect(first.url).toMatch(/^\/api\/v1\/wallet\/apple\/download\/[^/]+$/);
        expect(Date.parse(first.expiresAt ?? "") - Date.now()).toBeLessThanOrEqual(10 * 60 * 1000 + 5000);
        expect((await addWalletPass(w.guest, cid, w.a.programId, "apple", "wallet-apple-0001")).url).toBe(first.url);
        const second = await addWalletPass(w.guest, cid, w.a.programId, "apple");
        const [a, b] = [await applePassOf(first), await applePassOf(second)];
        expect(b.json.serialNumber).toBe(a.json.serialNumber);
        expect(b.json.barcodes?.[0]?.message).toBe(a.json.barcodes?.[0]?.message);
      }));

    it("serves a signed pass without a cookie until the link expires", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        need(ctx, "apple");
        const cid = await scanIn(w.a, w.guest);
        await accrue(cid, 2);
        const link = await addWalletPass(w.guest, cid, w.a.programId, "apple");
        const res = await fetch(`${serverUrl}${link.url}`);
        expect(res.status).toBe(200);
        expect(res.headers.get("content-type")).toMatch(/^application\/vnd\.apple\.pkpass/);
        const { json, files } = readApplePass(new Uint8Array(await res.arrayBuffer()));
        expect(json).toMatchObject({ formatVersion: 1, organizationName: "Кофейня A" });
        expect(json.passTypeIdentifier).toBeTruthy();
        expect(json.teamIdentifier).toBeTruthy();
        expect(json.authenticationToken.length).toBeGreaterThanOrEqual(16);
        expect(json.webServiceURL).toMatch(/\/api\/v1\/wallet\/apple$/);
        expect(json.barcodes?.[0]).toMatchObject({ format: "PKBarcodeFormatQR" });
        expect(json.barcodes?.[0]?.message).toHaveLength(26);
        expect(appleBalances(json)).toEqual({ stamps: 2 });
        expect(json.storeCard.primaryFields?.[0]?.changeMessage).toContain("%@");
        expect(files.has("icon.png")).toBe(true);

        await advance(10 * 60 + 1);
        expect(await refusal(ctx, () => new Actor("safari").client.walletApple.download(lastSegment(link.url)))).toMatchObject({ code: "NOT_FOUND" });
        expect(await refusal(ctx, () => new Actor("safari").client.walletApple.download("x".repeat(43)))).toMatchObject({ code: "NOT_FOUND" });
      }));

    it("registers a device, pushes it a changed pass and answers 304 for an unchanged one", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        need(ctx, "apple");
        const cid = await scanIn(w.a, w.guest);
        const { json } = await applePassOf(await addWalletPass(w.guest, cid, w.a.programId, "apple"));
        const device = new Actor("iphone", { origin: null }).client.walletApple;
        const auth = appleAuth(json);

        expect(await refusal(ctx, () => device.register({ ...auth, authToken: "y".repeat(32) }, { pushToken: "push-1" }))).toMatchObject({ status: 401 });
        expect(await refusal(ctx, () => device.register({ ...auth, serial: "wps_unknown" }, { pushToken: "push-1" }))).toMatchObject({ status: 401 });
        expect((await device.register(auth, { pushToken: "push-1" })).status).toBe(201);
        expect((await device.register(auth, { pushToken: "push-1" })).status).toBe(200);

        const listed = await device.serials(auth.device, auth.passType);
        expect(listed?.serialNumbers).toEqual([json.serialNumber]);
        const tag = listed?.lastUpdated ?? "";
        expect(await device.serials(auth.device, auth.passType, { passesUpdatedSince: tag })).toBeUndefined();
        const before = await device.pass(auth);
        expect(before.status).toBe(200);
        expect(before.lastModified).toBeTruthy();

        await sleep(1100); // Last-Modified has a resolution of one second
        await accrue(cid, 2);
        await waitForWalletUpdate(cid, (u) => u.kind === "apns" && u.passId === json.serialNumber && u.balance?.["stamps"] === 2);
        expect((await device.serials(auth.device, auth.passType, { passesUpdatedSince: tag }))?.serialNumbers).toEqual([json.serialNumber]);
        const after = await device.pass(auth, { ifModifiedSince: before.lastModified });
        expect(after.status).toBe(200);
        expect(appleBalances(readApplePass(after.bytes).json)).toEqual({ stamps: 2 });
        expect((await device.pass(auth, { ifModifiedSince: after.lastModified })).status).toBe(304);
        await device.log({ logs: ["conformance log line"] });
      }));

    it("stops pushing a device after it unregisters", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        need(ctx, "apple");
        const cid = await scanIn(w.a, w.guest);
        const { json } = await applePassOf(await addWalletPass(w.guest, cid, w.a.programId, "apple"));
        const device = new Actor("iphone", { origin: null }).client.walletApple;
        const auth = appleAuth(json);
        await device.register(auth, { pushToken: "push-2" });
        expect((await device.unregister(auth)).status).toBe(200);
        expect((await device.unregister(auth)).status).toBe(200);
        await accrue(cid, 1);
        await sleep(2500);
        expect((await walletUpdatesOf(cid)).filter((u) => u.kind === "apns")).toEqual([]);
      }));

    it("shows the Program's Locations with coordinates, at most 10, in creation order", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        need(ctx, "apple");
        await setup({ planA: { quotas: { "locations.max": 20 } } });
        await w.ownerA.client.entities.update("location", loc(w.a, 0).locationId, { coordinates: { lat: 55.755864, lng: 37.617698 } });
        const names: string[] = [];
        for (let i = 1; i <= 11; i++) {
          const name = `Точка ${i}`;
          names.push(name);
          await w.ownerA.client.entities.create("location", { name, coordinates: { lat: 55 + i / 100, lng: 37 + i / 100 } });
        }
        const cid = await scanIn(w.a, w.guest);
        const { json } = await applePassOf(await addWalletPass(w.guest, cid, w.a.programId, "apple"));
        expect(json.locations).toHaveLength(10);
        expect(json.locations?.[0]).toMatchObject({ latitude: 55.755864, longitude: 37.617698 });
        expect(json.locations?.[1]).toMatchObject({ latitude: 55.01, longitude: 37.01 });
        expect(json.locations?.[1]?.relevantText).toContain(names[0]);
      }));

    it("uses the brand color only with the branding feature", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        need(ctx, "apple");
        await setup({ planA: { features: ["branding"] } });
        const brand = { scope: "public" as const, patch: { brandColor: "#112233" } };
        await w.ownerA.client.entities.patchAttrs("business", w.a.businessId, brand);
        await w.ownerB.client.entities.patchAttrs("business", w.b.businessId, brand);
        const inA = await applePassOf(await addWalletPass(w.guest, await scanIn(w.a, w.guest), w.a.programId, "apple"));
        const inB = await applePassOf(await addWalletPass(w.guest, await scanIn(w.b, w.guest), w.b.programId, "apple"));
        expect(inA.json.backgroundColor).toBe("rgb(17, 34, 51)");
        expect(inB.json.backgroundColor).not.toBe("rgb(17, 34, 51)");
      }));

    it("writes the labels in the language of the request", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        need(ctx, "apple");
        const ru = w.guest.with({ locale: "ru" });
        const en = new Actor("english guest", { locale: "en" });
        const ruPass = await applePassOf(await addWalletPass(ru, await scanIn(w.a, ru), w.a.programId, "apple"));
        const enPass = await applePassOf(await addWalletPass(en, await scanIn(w.a, en), w.a.programId, "apple"));
        const label = (p: typeof ruPass) => p.json.storeCard.primaryFields?.[0]?.label;
        expect(label(ruPass)).toBeTruthy();
        expect(label(enPass)).toBeTruthy();
        expect(label(enPass)).not.toBe(label(ruPass));
      }));
  });

  describe("Google", () => {
    it("builds a save link with the class, the object, the balance and the Pass code", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        need(ctx, "google");
        const cid = await scanIn(w.a, w.guest);
        await accrue(cid, 3);
        const link = await addWalletPass(w.guest, cid, w.a.programId, "google");
        const jwt = googleJwtOf(link);
        expect(jwt).toMatchObject({ aud: "google", typ: "savetowallet" });
        expect(jwt.payload.loyaltyClasses?.length).toBe(1);
        const object = jwt.payload.loyaltyObjects?.[0];
        expect(object).toMatchObject({ state: "ACTIVE", classId: jwt.payload.loyaltyClasses?.[0]?.id, barcode: { type: "QR_CODE" } });
        expect(object?.barcode.value).toHaveLength(26);
        expect(object?.loyaltyPoints?.balance?.int).toBe(3);
        const again = googleJwtOf(await addWalletPass(w.guest, cid, w.a.programId, "google")).payload.loyaltyObjects?.[0];
        expect(again?.id).toBe(object?.id);
        expect(again?.barcode.value).toBe(object?.barcode.value);
      }));

    it("updates the object silently and notifies when a Reward becomes available", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        need(ctx, "google");
        const cid = await scanIn(w.a, w.guest);
        const object = googleJwtOf(await addWalletPass(w.guest, cid, w.a.programId, "google")).payload.loyaltyObjects?.[0];
        const passId = (object?.id ?? "").split(".").pop();
        await accrue(cid, 1);
        const quiet = await waitForWalletUpdate(cid, (u) => u.kind === "object" && u.balance?.["stamps"] === 1);
        expect(quiet).toMatchObject({ provider: "google", passId, state: "active" });
        expect(quiet.notify ?? false).toBe(false);
        await adjust(cid, 5);
        const loud = await waitForWalletUpdate(cid, (u) => u.kind === "object" && u.balance?.["stamps"] === 6);
        expect(loud.notify).toBe(true);
      }));
  });

  it("voids every pass of the guest when the guest deletes their data", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const cid = await scanIn(w.a, w.guest);
      const device = new Actor("iphone", { origin: null }).client.walletApple;
      let auth: ReturnType<typeof appleAuth> | undefined;
      if (providers.includes("apple")) {
        auth = appleAuth((await applePassOf(await addWalletPass(w.guest, cid, w.a.programId, "apple"))).json);
        await device.register(auth, { pushToken: "push-3" });
      }
      if (providers.includes("google")) await addWalletPass(w.guest, cid, w.a.programId, "google");
      await w.guest.client.guest.deleteData();

      if (auth) {
        await waitForWalletUpdate(cid, (u) => u.kind === "apns" && u.state === "voided");
        const voided = readApplePass((await device.pass(auth)).bytes).json;
        expect(voided.voided).toBe(true);
        expect(voided.barcodes ?? []).toEqual([]);
        expect(appleBalances(voided)).toEqual({});
      }
      if (providers.includes("google")) await waitForWalletUpdate(cid, (u) => u.kind === "object" && u.state === "voided");
    }));
});

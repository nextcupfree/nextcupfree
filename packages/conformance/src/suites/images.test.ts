// Images, logo, the branding flag of the guest view and the branded Install link manifest
// (docs/protocol.md, «Картинки и брендинг», «API гостя»).
import { describe, expect, it } from "vitest";
import type { Image } from "@nextcupfree/sdk";
import { blob, gif, jpeg, oversized, png, svg, webpAlpha, webpLossless, webpLossy } from "../image-fixtures.ts";
import {
  admin,
  exampleProgram,
  loc,
  refusal,
  scanIn,
  serverUrl,
  skipIfNotImplemented,
  staff,
  world,
  type World,
} from "../support.ts";

type Ctx = { skip: (note?: string) => never };

/** A world whose business A has the plan feature `branding`. */
const branded = (quotas?: Record<string, number>) =>
  world(exampleProgram(), { planA: quotas ? { features: ["branding"], quotas } : { features: ["branding"] } });

const pngFile = (w = 4, h = 4) => blob(png(w, h), "image/png");

async function upload(ctx: Ctx, w: World, file: Blob = pngFile()): Promise<Image> {
  return skipIfNotImplemented(ctx, () => w.ownerA.client.images.upload(file));
}

/** A third business with `branding` and its Owner (to test images of another business). */
async function brandedStranger() {
  const c = await admin.client.testSupport.createBusiness({ name: "Кофейня C", locations: 1, program: exampleProgram(), plan: { features: ["branding"] } });
  return { c, owner: await staff("ownerC", c.businessId, "owner") };
}

/** The manifest JSON of an Install link. */
async function manifestOf(manifestUrl: string): Promise<{ name?: string; short_name?: string; icons?: Array<{ src?: string; sizes?: string; type?: string }> }> {
  const res = await fetch(`${serverUrl}${manifestUrl}`);
  expect(res.status).toBe(200);
  return (await res.json()) as never;
}

describe("image upload", () => {
  it("is done by the Owner only", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await branded();
      await upload(ctx, w);
      expect(await refusal(ctx, () => w.cashierA.client.images.upload(pngFile()))).toMatchObject({ code: "FORBIDDEN", status: 403 });
    }));

  it("needs the plan feature branding, checked before the content", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await world();
      const err = await refusal(ctx, () => w.ownerA.client.images.upload(pngFile()));
      expect(err).toMatchObject({ code: "FEATURE_NOT_IN_PLAN", status: 403, details: { feature: "branding" } });
      expect(await refusal(ctx, () => w.ownerA.client.images.upload(blob(gif, "image/png")))).toMatchObject({ code: "FEATURE_NOT_IN_PLAN" });
    }));

  it("counts stored images against images.max, checked before the content", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await branded({ "images.max": 1 });
      const first = await upload(ctx, w);
      const err = await refusal(ctx, () => w.ownerA.client.images.upload(pngFile()));
      expect(err).toMatchObject({ code: "QUOTA_EXCEEDED", status: 422, details: { quota: "images.max", limit: 1 } });
      expect(await refusal(ctx, () => w.ownerA.client.images.upload(blob(gif, "image/png")))).toMatchObject({ code: "QUOTA_EXCEEDED" });
      // deleting frees the place
      await w.ownerA.client.entities.delete("image", first.id);
      await upload(ctx, w);
    }));

  it("exposes images.max 20 on the free plan", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await world();
      expect((await w.ownerA.client.auth.session()).business.plan.quotas).toMatchObject({ "images.max": 20 });
    }));

  it.for([
    ["an empty body", () => blob(new Uint8Array(0), "image/png"), "empty"],
    ["more than 256 KB", () => blob(oversized(), "image/png"), "tooLarge"],
    ["a GIF", () => blob(gif, "image/png"), "type"],
    ["an SVG", () => blob(svg, "image/png"), "type"],
    ["a JPEG declared as PNG", () => blob(jpeg, "image/png"), "type"],
    ["a PNG declared as WebP", () => blob(png(2, 2), "image/webp"), "type"],
    ["a PNG wider than 1024", () => blob(png(1025, 1), "image/png"), "dimensions"],
    ["a PNG taller than 1024", () => blob(png(1, 1025), "image/png"), "dimensions"],
  ] as const)("refuses %s", ([, file, reason], ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await branded();
      const err = await refusal(ctx, () => w.ownerA.client.images.upload(file()));
      expect(err).toMatchObject({ code: "VALIDATION_FAILED", status: 400, details: { field: "image", reason } });
      expect((await w.ownerA.client.entities.list("image")).items).toEqual([]);
    }));

  it.for([
    ["PNG", () => blob(png(1024, 1), "image/png"), "image/png", 1024, 1],
    ["JPEG", () => blob(jpeg, "image/jpeg"), "image/jpeg", 3, 2],
    ["lossless WebP", () => blob(webpLossless, "image/webp"), "image/webp", 3, 2],
    ["lossy WebP", () => blob(webpLossy, "image/webp"), "image/webp", 3, 2],
    ["WebP with alpha", () => blob(webpAlpha, "image/webp"), "image/webp", 3, 2],
  ] as const)("stores a %s as is and serves it to everyone", ([, file, contentType, width, height], ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await branded();
      const sent = file();
      const image = await upload(ctx, w, sent);
      expect(image).toMatchObject({ contentType, bytes: sent.size, width, height, url: `/api/v1/images/${image.id}` });
      expect(typeof image.createdAt).toBe("string");

      const res = await fetch(`${serverUrl}${image.url}`); // no cookies, no Origin
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe(contentType);
      expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      expect(res.headers.get("content-security-policy")).toBe("default-src 'none'; sandbox");
      expect(res.headers.get("cross-origin-resource-policy")).toBe("same-origin");
      expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array(await sent.arrayBuffer()));
    }));

  it("returns the same image when replayed with the same Idempotency-Key", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await branded();
      const fixed = w.ownerA.with({ idempotencyKey: "image-replay-0001" });
      const first = await skipIfNotImplemented(ctx, () => fixed.client.images.upload(pngFile()));
      const replay = await fixed.client.images.upload(pngFile());
      expect(replay.id).toBe(first.id);
      expect((await w.ownerA.client.entities.list("image")).items).toHaveLength(1);
    }));

  it("answers NOT_FOUND for an unknown image", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await branded();
      await upload(ctx, w);
      const res = await fetch(`${serverUrl}/api/v1/images/img_unknown`);
      expect(res.status).toBe(404);
      expect(await res.json()).toMatchObject({ error: { code: "NOT_FOUND" } });
    }));
});

describe("image entities", () => {
  it("are listed, read and deleted by the Owner of the business only", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await branded();
      const image = await upload(ctx, w);
      const listed = await w.ownerA.client.entities.list("image");
      expect(listed.items).toEqual([expect.objectContaining({ id: image.id, contentType: "image/png", width: 4, height: 4 })]);
      expect(await w.ownerA.client.entities.get("image", image.id)).toMatchObject({ id: image.id, url: image.url });

      expect(await refusal(ctx, () => w.cashierA.client.entities.list("image"))).toMatchObject({ code: "FORBIDDEN" });
      expect(await refusal(ctx, () => w.ownerB.client.entities.get("image", image.id))).toMatchObject({ code: "NOT_FOUND" });
      expect(await refusal(ctx, () => w.ownerB.client.entities.delete("image", image.id))).toMatchObject({ code: "NOT_FOUND" });
      expect((await w.ownerB.client.entities.list("image")).items).toEqual([]);

      await w.ownerA.client.entities.delete("image", image.id);
      expect((await fetch(`${serverUrl}${image.url}`)).status).toBe(404);
      expect((await w.ownerA.client.entities.list("image")).items).toEqual([]);
    }));

  it("are not created or changed through CRUD", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await branded();
      const image = await upload(ctx, w);
      // like other kinds that CRUD cannot create (redemption)
      expect(await refusal(ctx, () => w.ownerA.client.entities.create("image", { attrs: {} } as never))).toMatchObject({ code: "FORBIDDEN" });
      expect(await refusal(ctx, () => w.ownerA.client.entities.update("image", image.id, { width: 1 } as never))).toMatchObject({
        code: "FORBIDDEN",
      });
    }));
});

describe("business logo", () => {
  it("is an image of the same business and needs branding to be set", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await branded();
      const image = await upload(ctx, w);
      const updated = await w.ownerA.client.entities.update("business", w.a.businessId, { logoImageId: image.id });
      expect(updated).toMatchObject({ logoImageId: image.id });
      expect((await w.ownerA.client.auth.session()).business).toMatchObject({ logoImageId: image.id });

      const { owner } = await brandedStranger();
      const foreign = await owner.client.images.upload(pngFile());
      expect(await refusal(ctx, () => w.ownerA.client.entities.update("business", w.a.businessId, { logoImageId: foreign.id }))).toMatchObject({
        code: "VALIDATION_FAILED",
        details: { field: "logoImageId" },
      });

      // business B has no branding: setting is refused, clearing is allowed
      expect(await refusal(ctx, () => w.ownerB.client.entities.update("business", w.b.businessId, { logoImageId: image.id }))).toMatchObject({
        code: "FEATURE_NOT_IN_PLAN",
        details: { feature: "branding" },
      });
      await w.ownerB.client.entities.update("business", w.b.businessId, { logoImageId: null });

      const cleared = await w.ownerA.client.entities.update("business", w.a.businessId, { logoImageId: null });
      expect(cleared).not.toHaveProperty("logoImageId");
    }));

  it("is cleared when its image is deleted", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await branded();
      const image = await upload(ctx, w);
      await w.ownerA.client.entities.update("business", w.a.businessId, { logoImageId: image.id });
      await w.ownerA.client.entities.delete("image", image.id);
      expect(await w.ownerA.client.entities.get("business", w.a.businessId)).not.toHaveProperty("logoImageId");
    }));
});

describe("guest view of branding", () => {
  it("tells the guest app whether the business has branding and shows the logo only then", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await branded();
      const free = await w.guest.client.guest.scan({ registerCode: loc(w.b, 0).registerCode });
      expect(free.business.branding).toBe(false);
      expect(free.business).not.toHaveProperty("logoImageId");

      const before = await w.guest.client.guest.scan({ registerCode: loc(w.a, 0).registerCode });
      expect(before.business.branding).toBe(true);
      expect(before.business).not.toHaveProperty("logoImageId");

      const image = await upload(ctx, w);
      await w.ownerA.client.entities.update("business", w.a.businessId, { logoImageId: image.id });
      const cards = (await w.guest.client.guest.cards()).cards;
      expect(cards.find((c) => c.business.id === w.a.businessId)?.business).toMatchObject({ branding: true, logoImageId: image.id });
      expect(cards.find((c) => c.business.id === w.b.businessId)?.business).toMatchObject({ branding: false });
    }));
});

describe("program attrs for the guest", () => {
  it("carry the public scope only, where custom stamp images live", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await branded();
      const before = await w.guest.client.guest.scan({ registerCode: loc(w.a, 0).registerCode });
      const programId = before.programs[0]?.id ?? "";
      const assetImages = { stampFilled: "img_any" };
      await w.ownerA.client.entities.patchAttrs("program", programId, { scope: "public", patch: { assetImages } });
      await w.ownerA.client.entities.patchAttrs("program", programId, { scope: "owner", patch: { note: "secret" } });
      const scanned = await w.guest.client.guest.scan({ registerCode: loc(w.a, 0).registerCode });
      expect(scanned.programs[0]?.attrs).toEqual({ public: { assetImages } });
      const card = (await w.guest.client.guest.cards()).cards.find((c) => c.business.id === w.a.businessId);
      expect(card?.programs[0]?.attrs).toEqual({ public: { assetImages } });
      // staff still see every scope they may read
      const entity = (await w.ownerA.client.entities.get("program", programId)) as { attrs?: unknown };
      expect(entity.attrs).toMatchObject({ public: { assetImages }, owner: { note: "secret" } });
    }));
});

describe("branded Install link manifest", () => {
  const longName = "Кофейня на Садовой улице";

  async function withLogo(ctx: Ctx, w: World, file: Blob) {
    const image = await upload(ctx, w, file);
    await w.ownerA.client.entities.update("business", w.a.businessId, { name: longName, logoImageId: image.id });
    return image;
  }

  it("carries the business name and a square logo of at least 192 px", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await branded();
      const image = await withLogo(ctx, w, pngFile(192, 192));
      await scanIn(w.a, w.guest);
      const service = await manifestOf((await w.guest.client.guest.createInstallLink()).manifestUrl);
      const m = await manifestOf((await w.guest.client.guest.createInstallLink({ businessId: w.a.businessId })).manifestUrl);
      expect(m.name).toBe(longName);
      expect(m.short_name).toBe([...longName].slice(0, 12).join(""));
      expect(m.icons).toEqual([{ src: `/api/v1/images/${image.id}`, sizes: "192x192", type: "image/png" }]);
      expect(service.name).not.toBe(longName);
      expect(service.icons ?? []).not.toContainEqual(expect.objectContaining({ src: `/api/v1/images/${image.id}` }));
    }));

  it("keeps the service icons for a logo that is not square or too small", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      for (const [width, height] of [[300, 200], [191, 191]] as const) {
        const w = await branded();
        const image = await withLogo(ctx, w, pngFile(width, height));
        await scanIn(w.a, w.guest);
        const service = await manifestOf((await w.guest.client.guest.createInstallLink()).manifestUrl);
        const m = await manifestOf((await w.guest.client.guest.createInstallLink({ businessId: w.a.businessId })).manifestUrl);
        expect(m.name).toBe(longName);
        expect(m.icons).toEqual(service.icons);
        expect(JSON.stringify(m.icons ?? [])).not.toContain(image.id);
      }
    }));

  it("is the service manifest without branding, without a card there or for an unknown business", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await branded();
      await withLogo(ctx, w, pngFile(192, 192));
      await scanIn(w.b, w.guest); // the guest has a card at B only
      const service = await manifestOf((await w.guest.client.guest.createInstallLink()).manifestUrl);
      for (const businessId of [w.b.businessId, w.a.businessId, "biz_unknown"]) {
        const m = await manifestOf((await w.guest.client.guest.createInstallLink({ businessId })).manifestUrl);
        expect({ name: m.name, short_name: m.short_name, icons: m.icons }).toEqual({ name: service.name, short_name: service.short_name, icons: service.icons });
      }
    }));

  it("keeps its branding when replayed", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await branded();
      await withLogo(ctx, w, pngFile(192, 192));
      await scanIn(w.a, w.guest);
      const fixed = w.guest.with({ idempotencyKey: "install-brand-0001" });
      await fixed.client.guest.createInstallLink({ businessId: w.a.businessId });
      const replay = await fixed.client.guest.createInstallLink({ businessId: w.a.businessId });
      expect((await manifestOf(replay.manifestUrl)).name).toBe(longName);
    }));
});

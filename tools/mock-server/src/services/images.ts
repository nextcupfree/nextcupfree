// Images of a business: upload in protocol order, public bytes (docs/protocol.md, «Картинки»).
import type { App } from "../app.ts";
import { checkImage } from "../models/image.ts";
import { brandingFeature, effectivePlan, hasFeature, quotaOf } from "../models/plan.ts";
import { Failure, featureNotInPlan, forbidden, notFound, quotaExceeded } from "../platform/errors.ts";
import { newId } from "../platform/ids.ts";
import { logger } from "../platform/log.ts";
import type { ImageRec, S } from "../store/store.ts";
import type { StaffCaller } from "./access.ts";
import * as views from "./views.ts";

const log = logger("images");

export const imagesOf = (app: App, businessId: string): ImageRec[] => [...app.store.images.values()].filter((i) => i.businessId === businessId);

/** Role → feature `branding` → quota `images.max` → content (`details.reason`). */
export function uploadImage(app: App, caller: StaffCaller, raw: { contentType: string | undefined; bytes: Uint8Array }): S["Image"] {
  if (caller.viewer !== "owner") throw forbidden("only the Owner may upload images");
  const plan = effectivePlan(caller.business, app.clock.now());
  if (!hasFeature(plan, brandingFeature)) throw featureNotInPlan(brandingFeature);
  const limit = quotaOf(plan, "images.max");
  if (limit !== undefined && imagesOf(app, caller.business.id).length >= limit) throw quotaExceeded("images.max", limit);
  const checked = checkImage(raw.contentType, raw.bytes);
  if ("reason" in checked) {
    log.debug("image refused", { businessId: caller.business.id, reason: checked.reason, bytes: raw.bytes.length });
    throw new Failure("VALIDATION_FAILED", `image refused: ${checked.reason}`, { field: "image", reason: checked.reason });
  }
  const rec: ImageRec = {
    id: newId("img"),
    businessId: caller.business.id,
    contentType: checked.type,
    bytes: raw.bytes,
    width: checked.width,
    height: checked.height,
    attrs: {},
    createdAt: app.clock.now(),
  };
  app.store.images.set(rec.id, rec);
  log.info("image stored", { businessId: rec.businessId, id: rec.id, type: rec.contentType, bytes: rec.bytes.length });
  return views.image(rec, caller.viewer);
}

/** Bytes for `GET /images/{id}`: public, any plan. */
export function imageBytes(app: App, id: string): ImageRec {
  const rec = app.store.images.get(id);
  if (!rec) throw notFound("image");
  return rec;
}

/** Deletes an image; a logo that uses it is cleared. */
export function removeImage(app: App, id: string): void {
  const rec = app.store.images.get(id);
  if (!rec) return;
  app.store.images.delete(id);
  const business = app.store.businesses.get(rec.businessId);
  if (business?.logoImageId === id) delete business.logoImageId;
  log.info("image deleted", { businessId: rec.businessId, id });
}

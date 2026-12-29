// Joining devices and recovering cards: Install link (ADR-0008), recovery email and passkeys.
import type { App } from "../app.ts";
import { deviceCookie, setCookie } from "../platform/cookies.ts";
import { notFound, unauthenticated } from "../platform/errors.ts";
import { newId, newToken } from "../platform/ids.ts";
import { logger } from "../platform/log.ts";
import type { DeviceRec, GuestRec, S } from "../store/store.ts";
import { type GuestCaller } from "./access.ts";
import { moveBagCodes } from "./bag-codes.ts";
import { moveClaims } from "./card-imports.ts";
import { mergeBirthday } from "./birthday.ts";
import { moveFeedback } from "./feedback.ts";
import { moveOffers } from "./offers.ts";
import { movePacks } from "./packs.ts";
import { moveResponses } from "./surveys.ts";
import { mergePartner } from "./partners.ts";
import { mergeReferrals } from "./referrals.ts";
import { normalizeEmail, sendEmail } from "./auth.ts";
import { consumeToken, issueToken, peekToken } from "./tokens.ts";
import { cards, imageUrl } from "./views.ts";
import { guestIdentities, moveGuestLinks } from "./social.ts";
import { preferredLocale } from "../models/locale.ts";
import { brandingFeature, effectivePlan, hasFeature } from "../models/plan.ts";
import { moveWalletPasses } from "./wallet.ts";

const log = logger("recovery");
const installTtlMs = 3600 * 1000;

/**
 * Merges guest `sourceId` into `targetId`: Customers move per business; where
 * both have one, the target Customer wins and keeps the source's balances and
 * operations. Devices, recovery methods and consents follow.
 */
export function mergeGuests(app: App, sourceId: string, targetId: string): void {
  if (sourceId === targetId) return;
  const source = app.store.guests.get(sourceId);
  const target = app.store.guests.get(targetId);
  if (!source || !target) return;
  let moved = 0;
  let merged = 0;
  for (const c of app.store.customersOfGuest(sourceId)) {
    const t = app.store.customerOf(targetId, c.businessId);
    if (!t) {
      c.guestId = targetId;
      moved++;
      continue;
    }
    for (const op of app.store.operations.values()) if (op.customerId === c.id) op.customerId = t.id;
    for (const s of app.store.scans.values()) if (s.customerId === c.id) s.customerId = t.id;
    for (const n of app.store.notifications) if (n.customerId === c.id) n.customerId = t.id;
    moveClaims(app, c.id, t.id);
    moveBagCodes(app, c.id, t.id);
    moveFeedback(app, c.id, t.id);
    moveResponses(app, c.id, t.id);
    moveOffers(app, c.id, t.id);
    movePacks(app, c.id, t.id);
    moveWalletPasses(app, c.id, t.id);
    mergeReferrals(app, c.id, t.id);
    mergePartner(c, t);
    if (t.referralCode === undefined && c.referralCode !== undefined) t.referralCode = c.referralCode;
    mergeBirthday(c, t);
    for (const r of app.store.redemptions.values()) {
      if (r.customerId !== c.id) continue;
      r.customerId = t.id;
      if (r.status === "pending") {
        r.status = "cancelled";
        delete r.confirmToken;
      }
    }
    for (const [programId, counters] of Object.entries(c.balances)) {
      const into = (t.balances[programId] ??= {});
      const changed = (t.balanceChangedAt[programId] ??= {});
      for (const [counter, value] of Object.entries(counters)) {
        into[counter] = (into[counter] ?? 0) + value;
        // The merge changes the balance: a Reminder occasion starts again, as on the server.
        changed[counter] = app.clock.now();
      }
    }
    if (!t.consent && c.consent) t.consent = c.consent;
    t.lastSeenAt = Math.max(t.lastSeenAt, c.lastSeenAt);
    app.store.customers.delete(c.id);
    merged++;
  }
  for (const d of app.store.devicesOfGuest(sourceId)) d.guestId = targetId;
  if (target.email === undefined && source.email !== undefined) target.email = source.email;
  target.passkeys.push(...source.passkeys);
  moveGuestLinks(source, target);
  app.store.guests.delete(sourceId);
  log.info("guests merged", { sourceId, targetId, moved, merged });
}

/** Makes the calling device a device of `target` (merging its previous guest) or creates one; returns the cookie. */
export function attachDevice(app: App, current: DeviceRec | undefined, target: GuestRec, secure: boolean): string {
  if (current) {
    mergeGuests(app, current.guestId, target.id);
    current.guestId = target.id;
    return setCookie(deviceCookie, current.token, secure);
  }
  const device: DeviceRec = { id: newId("dev"), token: newToken(32), guestId: target.id, createdAt: app.clock.now() };
  app.store.devices.set(device.token, device);
  log.info("device joined", { guestId: target.id, deviceId: device.id });
  return setCookie(deviceCookie, device.token, secure);
}

/** Smallest side of a logo used as the app icon (Android installability needs 192 px). */
const minIconSide = 192;

/**
 * Name and icon of the business for the manifest: only for a live Customer of the guest there and a
 * plan with branding; the logo only when square and at least 192 px. Fixed when the link is created.
 */
function installBranding(app: App, caller: GuestCaller, businessId: string | undefined): Record<string, string | undefined> {
  if (businessId === undefined) return {};
  const business = app.store.businesses.get(businessId);
  if (!business || !app.store.customerOf(caller.guest.id, business.id) || !hasFeature(effectivePlan(business, app.clock.now()), brandingFeature)) {
    log.debug("install link not branded", { businessId, known: business !== undefined });
    return {};
  }
  const logo = business.logoImageId ? app.store.images.get(business.logoImageId) : undefined;
  const icon = logo && logo.width === logo.height && logo.width >= minIconSide ? logo : undefined;
  log.debug("install link branded", { businessId, icon: icon !== undefined });
  return {
    brandName: business.name,
    brandIconId: icon?.id,
    brandIconSizes: icon && `${icon.width}x${icon.height}`,
    brandIconType: icon?.contentType,
  };
}

export function createInstallLink(app: App, caller: GuestCaller, input?: S["InstallLinkInput"]): S["InstallLink"] {
  const token = issueToken(app, "install", installTtlMs, { guestId: caller.guest.id, ...installBranding(app, caller, input?.businessId) });
  log.info("install link created", { guestId: caller.guest.id });
  return { manifestUrl: `/api/v1/manifest/${token.token}`, expiresAt: new Date(token.expiresAt).toISOString() };
}

export function installManifest(app: App, token: string): Record<string, unknown> {
  const rec = peekToken(app, token, ["install"]);
  if (!rec) throw notFound("install link");
  const brand = rec.data["brandName"];
  const iconId = rec.data["brandIconId"];
  return {
    // Stable app id: start_url differs per install, the app must not.
    id: "/",
    name: brand ?? "nextcupfree",
    short_name: brand === undefined ? "nextcupfree" : [...brand].slice(0, 12).join(""),
    start_url: `/?install=${token}`,
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#6B3E26",
    icons: iconId === undefined ? [] : [{ src: imageUrl(iconId), sizes: rec.data["brandIconSizes"], type: rec.data["brandIconType"] }],
  };
}

export function claimInstall(app: App, current: DeviceRec | undefined, token: string, secure: boolean): { cards: S["GuestCards"]; cookie: string } {
  const rec = consumeToken(app, token, ["install"]);
  const target = rec && app.store.guests.get(rec.data["guestId"] ?? "");
  if (!target) throw unauthenticated("invalid or expired install link");
  const cookie = attachDevice(app, current, target, secure);
  return { cards: cards(app, target.id), cookie };
}

function maskEmail(email: string): string {
  const [local = "", domain = ""] = email.split("@");
  return `${local.slice(0, 1)}***@${domain}`;
}

export function recoveryInfo(guest: GuestRec): S["GuestRecovery"] {
  return {
    ...(guest.email !== undefined ? { email: maskEmail(guest.email) } : {}),
    passkeys: guest.passkeys.map((p) => ({ id: p.id, ...(p.name !== undefined ? { name: p.name } : {}), createdAt: new Date(p.createdAt).toISOString() })),
    social: guestIdentities(guest),
  };
}

/**
 * Sends a recovery link to the owner of the address, or a link-this-address email to a guest without one,
 * in the language of the request's `Accept-Language`.
 */
export function requestRecoveryEmail(app: App, caller: GuestCaller | undefined, input: S["EmailInput"], acceptLanguage: string | undefined): void {
  const email = normalizeEmail(input.email);
  const owner = [...app.store.guests.values()].find((g) => g.email === email);
  const locale = preferredLocale(acceptLanguage);
  if (owner) {
    sendEmail(app, email, "guest-recovery", "guest-recovery", { mode: "recover", guestId: owner.id }, locale, "accept-language");
    return;
  }
  if (caller && caller.guest.email === undefined) {
    sendEmail(app, email, "guest-recovery", "guest-recovery", { mode: "link", guestId: caller.guest.id, email }, locale, "accept-language");
    return;
  }
  log.debug("recovery email skipped");
}

export function verifyRecoveryEmail(app: App, current: DeviceRec | undefined, token: string, secure: boolean): { cards: S["GuestCards"]; cookie: string } {
  const rec = consumeToken(app, token, ["guest-recovery"]);
  const target = rec && app.store.guests.get(rec.data["guestId"] ?? "");
  if (!rec || !target) throw unauthenticated("invalid or expired link");
  const email = rec.data["email"];
  if (rec.data["mode"] === "link" && email !== undefined && ![...app.store.guests.values()].some((g) => g.email === email)) {
    target.email = email;
    log.info("recovery email linked", { guestId: target.id });
  }
  const cookie = attachDevice(app, current, target, secure);
  return { cards: cards(app, target.id), cookie };
}

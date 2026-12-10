// Social sign-in (docs/protocol.md, «Вход через провайдеров»): one-time states bound
// to the browser by the `ncf_social` cookie, a simulated provider for every enabled provider id,
// staff sign-in / sign-up / linking and the guest's «Привязать кабинет» (link or recover).
import type { App } from "../app.ts";
import type { Locale } from "../models/locale.ts";
import { freePlan } from "../models/plan.ts";
import { clearSocialCookie, deviceCookie, setSocialCookie, socialCookie } from "../platform/cookies.ts";
import { invalid, notFound, unauthenticated } from "../platform/errors.ts";
import type { Ctx, Reply } from "../platform/http.ts";
import { newId, newToken } from "../platform/ids.ts";
import { logger } from "../platform/log.ts";
import type { DeviceRec, GuestRec, S, SocialCodeRec, SocialLinkRec, SocialStateRec, StaffRec } from "../store/store.ts";
import { maybeDevice, maybeStaff, staffOf } from "./access.ts";
import { normalizeEmail, sendEmail, signInPasskeyOwner } from "./auth.ts";
import { attachDevice } from "./recovery.ts";
import { cards } from "./views.ts";

const log = logger("social");
const stateTtlMs = 10 * 60 * 1000;

/** Providers that report no verified email (a sign-up through them needs a typed email). */
export const withoutEmail: ReadonlySet<string> = new Set(["telegram", "vk"]);

/** Providers that answer with a form and come back through `socialReturn` (like Sign in with Apple). */
export const returnsByForm: ReadonlySet<string> = new Set(["apple"]);

/** What `socialReturn` passes on to the app; every other field of the provider's form is dropped. */
const returnKept = ["state", "code", "error"] as const;
const maxReturnField = 4096;
export const maxReturnBody = 16 * 1024;

/** The NOT_FOUND of a provider that is not enabled. */
function requireEnabled(app: App, provider: string): void {
  if (!app.config.socialProviders.includes(provider)) {
    log.debug("provider not enabled", { provider });
    throw notFound("social provider");
  }
}

const stateRefused = () => invalid("state", "the sign-in state is unknown, expired, used or belongs to another browser", { reason: "invalid" });

/** The simulated provider page of the mock; it carries the state as the `state` parameter. */
function authorizeUrl(app: App, rec: SocialStateRec): string {
  const url = new URL(`/_dev/social/${encodeURIComponent(rec.provider)}`, app.baseUrl);
  url.searchParams.set("state", rec.state);
  return url.toString();
}

/** Where the provider sends the browser back: `/social/<provider>` of the guest app or the admin app. */
export function callbackUrl(app: App, rec: SocialStateRec): string {
  const base = rec.app === "guest" ? app.config.guestAppUrl : app.config.adminAppUrl;
  return `${base}/social/${encodeURIComponent(rec.provider)}`;
}

/** Where a form-answering provider posts back: `socialReturn` on the app's own origin (its `/api` reaches the server). */
export function returnUrl(app: App, rec: SocialStateRec): string {
  const base = rec.app === "guest" ? app.config.guestAppUrl : app.config.adminAppUrl;
  return `${base}/api/v1/social/${encodeURIComponent(rec.provider)}/return/${rec.app}`;
}

/**
 * `socialReturn`: keeps `state`, `code` and `error` of a form-answering provider's answer and sends the
 * browser to the app's `/social/<provider>`. Changes nothing (no cookies, the state is not taken).
 */
export function returnFromProvider(app: App, provider: string, appName: string, readFields: () => URLSearchParams): Reply {
  if (!app.config.socialProviders.includes(provider) || !returnsByForm.has(provider)) {
    log.debug("form return refused", { provider, app: appName, why: "provider does not answer with a form" });
    throw notFound("social provider");
  }
  if (appName !== "guest" && appName !== "staff") {
    log.debug("form return refused", { provider, app: appName, why: "unknown app" });
    throw notFound("app");
  }
  const fields = readFields();
  const kept = new URLSearchParams();
  for (const name of returnKept) {
    const value = fields.get(name);
    if (value === null) continue;
    if (value.length > maxReturnField) throw invalid(name, `${name} is longer than ${maxReturnField} characters`);
    kept.set(name, value);
  }
  const dropped = [...new Set(fields.keys())].filter((k) => !(returnKept as readonly string[]).includes(k)).length;
  log.debug("form return", { provider, app: appName, kept: [...kept.keys()], dropped });
  const base = appName === "guest" ? app.config.guestAppUrl : app.config.adminAppUrl;
  return {
    status: 303,
    headers: { Location: `${base}/social/${encodeURIComponent(provider)}?${kept.toString()}`, "Referrer-Policy": "no-referrer" },
  };
}

function newState(app: App, rec: Omit<SocialStateRec, "state" | "binding" | "expiresAt" | "used">, secure: boolean): Reply {
  const state: SocialStateRec = { ...rec, state: newToken(32), binding: newToken(24), expiresAt: app.clock.now() + stateTtlMs, used: false };
  app.store.socialStates.set(state.state, state);
  log.debug("state created", { app: rec.app, provider: rec.provider, intent: rec.intent, device: rec.deviceToken !== undefined });
  return {
    status: 200,
    body: { authorizeUrl: authorizeUrl(app, state), expiresAt: new Date(state.expiresAt).toISOString() },
    cookies: [setSocialCookie(state.binding, secure)],
  };
}

/** A live state (unused, unexpired) of an app; undefined otherwise. */
export function liveState(app: App, state: string): SocialStateRec | undefined {
  const rec = app.store.socialStates.get(state);
  if (!rec || rec.used || app.clock.now() >= rec.expiresAt) return undefined;
  return rec;
}

/** Takes the state once (also when the completion is refused later) and checks the browser binding. */
function takeState(ctx: Ctx, appName: SocialStateRec["app"], state: string): SocialStateRec {
  const rec = ctx.app.store.socialStates.get(state);
  if (!rec) {
    log.debug("state unknown", { app: appName });
    throw stateRefused();
  }
  const expired = ctx.app.clock.now() >= rec.expiresAt;
  const wasUsed = rec.used;
  rec.used = true;
  const binding = ctx.cookies[socialCookie];
  if (wasUsed || expired || rec.app !== appName || binding === undefined || binding !== rec.binding) {
    const why = wasUsed ? "used" : expired ? "expired" : rec.app !== appName ? "other app" : "other browser";
    if (why === "used" || why === "other browser") log.warn("state refused", { app: appName, provider: rec.provider, why });
    else log.debug("state refused", { app: appName, provider: rec.provider, why });
    throw stateRefused();
  }
  return rec;
}

/** What the simulated provider reports for the callback parameters; `providerRejected` otherwise. */
function exchange(app: App, rec: SocialStateRec, params: Record<string, string>): SocialCodeRec {
  const code = params["code"];
  const account = code === undefined ? undefined : app.store.socialCodes.get(code);
  if (!account || account.state !== rec.state || account.provider !== rec.provider) {
    log.debug("provider rejected the parameters", { provider: rec.provider });
    throw invalid("params", "the provider did not confirm the sign-in", { reason: "providerRejected" });
  }
  app.store.socialCodes.delete(account.code);
  return account;
}

/** Issues the simulated provider's code for a live state and an account (`/_test/social/authorize`, dev page). */
export function authorize(app: App, input: S["TestSocialAuthorizeInput"]): { rec: SocialStateRec; params: Record<string, string> } {
  const rec = liveState(app, input.state);
  if (!rec) throw notFound("sign-in state");
  const code: SocialCodeRec = { code: newToken(24), state: rec.state, provider: rec.provider, subject: input.subject, emailVerified: input.emailVerified ?? true };
  // Like the real ones, simulated Telegram and VK ID report no email.
  if (input.email !== undefined && !withoutEmail.has(rec.provider)) code.email = normalizeEmail(input.email);
  app.store.socialCodes.set(code.code, code);
  log.debug("simulated provider authorized", { provider: rec.provider, email: code.email !== undefined, emailVerified: code.emailVerified });
  return { rec, params: { code: code.code } };
}

const identity = (l: SocialLinkRec): S["SocialIdentity"] => ({ provider: l.provider, linkedAt: new Date(l.linkedAt).toISOString() });
const identities = (links: SocialLinkRec[] | undefined) => (links ?? []).map(identity);

function staffWith(app: App, provider: string, subject: string): StaffRec | undefined {
  for (const s of app.store.staff.values()) if (s.social?.some((l) => l.provider === provider && l.subject === subject)) return s;
  return undefined;
}

function guestWith(app: App, provider: string, subject: string): GuestRec | undefined {
  for (const g of app.store.guests.values()) if (g.social?.some((l) => l.provider === provider && l.subject === subject)) return g;
  return undefined;
}

function link(holder: { social?: SocialLinkRec[] }, provider: string, subject: string, at: number): void {
  (holder.social ??= []).push({ provider, subject, linkedAt: at });
}

const ignoredOutsideSignUp = (input: S["SocialStaffStartInput"]) => input.intent !== "signUp" && (input.businessName !== undefined || input.email !== undefined);

// ---- Staff ----

export function startStaff(ctx: Ctx, provider: string, input: S["SocialStaffStartInput"]): Reply {
  requireEnabled(ctx.app, provider);
  if (ignoredOutsideSignUp(input)) log.debug("businessName/email ignored", { intent: input.intent });
  const rec: Omit<SocialStateRec, "state" | "binding" | "expiresAt" | "used"> = { app: "staff", provider, intent: input.intent };
  if (input.intent === "link") rec.staffId = staffOf(ctx).staff.id;
  if (input.intent === "signUp") {
    if (input.businessName === undefined) throw invalid("businessName", "businessName is required for a sign-up");
    if (withoutEmail.has(provider) && input.email === undefined) {
      throw invalid("email", `${provider} reports no email: type one for a sign-up`, { reason: "required" });
    }
    rec.businessName = input.businessName;
    if (input.email !== undefined) rec.email = normalizeEmail(input.email);
    if (input.locale !== undefined) rec.locale = input.locale;
  }
  return newState(ctx.app, rec, ctx.secure);
}

function staffByEmail(app: App, email: string): StaffRec | undefined {
  for (const s of app.store.staff.values()) if (s.email === email) return s;
  return undefined;
}

function createOwner(app: App, email: string, businessName: string, locale: Locale): StaffRec {
  const now = app.clock.now();
  const businessId = newId("biz");
  app.store.businesses.set(businessId, { id: businessId, name: businessName, plan: freePlan(), attrs: {}, createdAt: now });
  const staff: StaffRec = { id: newId("stf"), businessId, role: "owner", displayName: email.split("@")[0] ?? email, email, locale, attrs: {}, createdAt: now, passkeys: [] };
  app.store.staff.set(staff.id, staff);
  log.info("business signed up through a provider", { businessId, staffId: staff.id, locale });
  return staff;
}

export function completeStaff(ctx: Ctx, input: S["SocialCompleteInput"]): Reply {
  const { app } = ctx;
  const rec = takeState(ctx, "staff", input.state);
  if (rec.intent === "link" && maybeStaff(ctx)?.staff.id !== rec.staffId) {
    log.warn("link completed by another Staff member", { provider: rec.provider });
    throw stateRefused();
  }
  requireEnabled(app, rec.provider);
  const account = exchange(app, rec, input.params);
  const { provider, subject } = account;
  const holder = staffWith(app, provider, subject);
  const done = (body: S["SocialStaffResult"], cookies: string[] = []): Reply => {
    log.debug("staff completion", { provider, intent: rec.intent, outcome: body.outcome });
    return { status: 200, body, cookies: [...cookies, clearSocialCookie(ctx.secure)] };
  };
  const refuse = (field: string, reason: string) => {
    log.debug("staff completion refused", { provider, intent: rec.intent, reason });
    return invalid(field, `social sign-in refused: ${reason}`, { reason });
  };

  if (rec.intent === "signIn") {
    if (!holder) throw refuse("provider", "notLinked");
    const { session, cookie } = signInPasskeyOwner(app, holder, ctx.secure);
    return done({ outcome: "signedIn", session }, [cookie]);
  }

  if (rec.intent === "link") {
    const staff = app.store.staff.get(rec.staffId ?? "");
    if (!staff) throw unauthenticated("staff member no longer exists");
    if (holder && holder.id !== staff.id) throw refuse("provider", "linkedElsewhere");
    if (!holder) {
      if (staff.social?.some((l) => l.provider === provider)) throw refuse("provider", "alreadyLinked");
      link(staff, provider, subject, app.clock.now());
      log.info("staff account linked", { staffId: staff.id, provider });
    }
    return done({ outcome: "linked", identities: identities(staff.social) });
  }

  // signUp
  if (holder) throw refuse("provider", "linkedElsewhere");
  const providerEmail = account.emailVerified ? account.email : undefined;
  const typed = rec.email;
  if (providerEmail !== undefined && (typed === undefined || typed === providerEmail)) {
    if (staffByEmail(app, providerEmail)) throw refuse("email", "taken");
    const owner = createOwner(app, providerEmail, rec.businessName ?? "", rec.locale ?? "ru");
    link(owner, provider, subject, app.clock.now());
    const { session, cookie } = signInPasskeyOwner(app, owner, ctx.secure);
    return done({ outcome: "signedIn", session }, [cookie]);
  }
  if (typed === undefined) throw refuse("email", "required");
  const existing = staffByEmail(app, typed);
  if (existing) {
    // As `/auth/sign-up` does: a sign-in link, nothing is linked.
    sendEmail(app, typed, "sign-in", "sign-in", { staffId: existing.id }, existing.locale, "recipient");
  } else {
    const locale = rec.locale ?? "ru";
    sendEmail(
      app,
      typed,
      "sign-up",
      "sign-up",
      { email: typed, businessName: rec.businessName, locale, socialProvider: provider, socialSubject: subject },
      locale,
      "sign-up",
    );
  }
  return done({ outcome: "checkEmail" });
}

/** Links the provider account of a sign-up email to the new Owner, if it is still free. */
export function linkAfterSignUp(app: App, staff: StaffRec, data: Record<string, string | undefined>): void {
  const provider = data["socialProvider"];
  const subject = data["socialSubject"];
  if (provider === undefined || subject === undefined) return;
  if (staffWith(app, provider, subject)) {
    log.debug("sign-up link: account linked elsewhere meanwhile, skipped", { provider });
    return;
  }
  link(staff, provider, subject, app.clock.now());
  log.info("staff account linked by a sign-up email", { staffId: staff.id, provider });
}

export function staffIdentities(ctx: Ctx): S["SocialIdentities"] {
  return { identities: identities(staffOf(ctx).staff.social) };
}

export function unlinkStaff(ctx: Ctx, provider: string): void {
  const { staff } = staffOf(ctx);
  requireEnabled(ctx.app, provider);
  const before = staff.social?.length ?? 0;
  staff.social = (staff.social ?? []).filter((l) => l.provider !== provider);
  log.debug("staff account unlinked", { staffId: staff.id, provider, removed: before - staff.social.length });
}

// ---- Guest ----

export function startGuest(ctx: Ctx, provider: string, input: S["GuestSocialStartInput"] | undefined): Reply {
  requireEnabled(ctx.app, provider);
  const device = maybeDevice(ctx);
  const rec: Omit<SocialStateRec, "state" | "binding" | "expiresAt" | "used"> = { app: "guest", provider };
  if (device) rec.deviceToken = device.token;
  if (input?.returnTo !== undefined) rec.returnTo = input.returnTo;
  return newState(ctx.app, rec, ctx.secure);
}

export function completeGuest(ctx: Ctx, input: S["SocialCompleteInput"]): Reply {
  const { app } = ctx;
  const rec = takeState(ctx, "guest", input.state);
  const presented = ctx.cookies[deviceCookie];
  if (rec.deviceToken !== presented) {
    log.warn("guest state completed on another device", { provider: rec.provider });
    throw stateRefused();
  }
  requireEnabled(app, rec.provider);
  const { provider, subject } = exchange(app, rec, input.params);
  const device: DeviceRec | undefined = maybeDevice(ctx);
  const own = device && app.store.guests.get(device.guestId);
  const holder = guestWith(app, provider, subject);
  const result = (outcome: S["GuestSocialResult"]["outcome"], guestId: string, cookies: string[] = []): Reply => {
    log.debug("guest completion", { provider, outcome, device: device !== undefined });
    const body: S["GuestSocialResult"] = { outcome, cards: cards(app, guestId).cards };
    if (rec.returnTo !== undefined) body.returnTo = rec.returnTo;
    return { status: 200, body, cookies: [...cookies, clearSocialCookie(ctx.secure)] };
  };
  const refuse = (reason: string) => {
    log.debug("guest completion refused", { provider, reason });
    return invalid("provider", `«Привязать кабинет» refused: ${reason}`, { reason });
  };

  if (holder && own && holder.id === own.id) return result("linked", own.id);
  if (holder) {
    const cookie = attachDevice(app, device, holder, ctx.secure);
    return result("joined", holder.id, [cookie]);
  }
  if (!own) throw refuse("notLinked");
  if (own.social?.some((l) => l.provider === provider)) throw refuse("alreadyLinked");
  link(own, provider, subject, app.clock.now());
  log.info("guest account linked", { guestId: own.id, provider });
  return result("linked", own.id);
}

export function guestIdentities(guest: GuestRec): S["SocialIdentity"][] {
  return identities(guest.social);
}

/** Moves Linked accounts of a merged guest; the target keeps its own account of a provider. */
export function moveGuestLinks(source: GuestRec, target: GuestRec): void {
  for (const l of source.social ?? []) {
    if (target.social?.some((t) => t.provider === l.provider)) {
      log.debug("linked account dropped on merge", { provider: l.provider });
      continue;
    }
    (target.social ??= []).push(l);
  }
}

export function unlinkGuest(app: App, guest: GuestRec, provider: string): void {
  requireEnabled(app, provider);
  const before = guest.social?.length ?? 0;
  guest.social = (guest.social ?? []).filter((l) => l.provider !== provider);
  log.debug("guest account unlinked", { guestId: guest.id, provider, removed: before - guest.social.length });
}

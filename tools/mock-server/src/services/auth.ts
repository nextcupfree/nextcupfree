// Staff sign-in: email links (sign-in, sign-up, invite) and invites.
import type { App } from "../app.ts";
import { emailLink as linkOf, emailTexts } from "../models/email.ts";
import { isLocale, type Locale } from "../models/locale.ts";
import { freePlan } from "../models/plan.ts";
import { invalid, notFound, unauthenticated } from "../platform/errors.ts";
import { newId } from "../platform/ids.ts";
import { logger } from "../platform/log.ts";
import type { LinkEmailKind, S, StaffRec, TokenKind } from "../store/store.ts";
import type { StaffCaller } from "./access.ts";
import { chosenLocale, type LocaleSource } from "./locales.ts";
import { linkAfterSignUp } from "./social.ts";
import { startSession } from "./test-support.ts";
import { consumeToken, issueToken, peekToken } from "./tokens.ts";
import { business as businessView, staffMember } from "./views.ts";

const log = logger("auth");
const linkTtlMs = 15 * 60 * 1000;
const inviteTtlMs = 7 * 24 * 3600 * 1000;

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

/** The language a stored token value names; `ru` when absent or unknown. */
export const localeOf = (v: string | undefined): Locale => (isLocale(v) ? v : "ru");

/** Records an email the server would send (see `/_test/emails`), written in `locale`. */
export function sendEmail(
  app: App,
  to: string,
  kind: LinkEmailKind,
  tokenKind: TokenKind,
  data: Record<string, string | undefined>,
  locale: Locale,
  source: LocaleSource,
): void {
  const now = app.clock.now();
  app.limiters.email.hit(to, now);
  const token = issueToken(app, tokenKind, linkTtlMs, data);
  chosenLocale(`email.${kind}`, locale, source);
  const { subject, text } = emailTexts(kind, locale, linkOf({ kind, token: token.token }, app.config));
  app.store.emails.unshift({ to, kind, token: token.token, sentAt: now, locale, subject, text });
  log.info("email recorded", { kind, locale });
}

function staffByEmail(app: App, email: string): StaffRec | undefined {
  for (const s of app.store.staff.values()) if (s.email === email) return s;
  return undefined;
}

export function signUp(app: App, input: S["SignUpInput"]): void {
  const email = normalizeEmail(input.email);
  const existing = staffByEmail(app, email);
  if (existing) {
    sendEmail(app, email, "sign-in", "sign-in", { staffId: existing.id }, existing.locale, "recipient");
    return;
  }
  const locale = input.locale ?? "ru";
  sendEmail(app, email, "sign-up", "sign-up", { email, businessName: input.businessName, locale }, locale, "sign-up");
}

export function emailLink(app: App, input: S["EmailInput"]): void {
  const email = normalizeEmail(input.email);
  const staff = staffByEmail(app, email);
  if (!staff) {
    log.debug("sign-in link for an unknown address skipped");
    return;
  }
  sendEmail(app, email, "sign-in", "sign-in", { staffId: staff.id }, staff.locale, "recipient");
}

export function acceptInvite(app: App, input: S["InviteAcceptInput"]): void {
  const invite = peekToken(app, input.token, ["invite"]);
  if (!invite) {
    log.warn("invite token rejected");
    return;
  }
  const email = normalizeEmail(input.email);
  // The inviting Owner's locale as of now; the one of the invite's creation if they are gone.
  const locale = app.store.staff.get(invite.data["inviterId"] ?? "")?.locale ?? localeOf(invite.data["locale"]);
  sendEmail(app, email, "invite", "invite-email", { invite: input.token, email, displayName: input.displayName, locale }, locale, "inviter");
}

function session(app: App, staff: StaffRec): S["Session"] {
  const business = app.store.businesses.get(staff.businessId);
  if (!business) throw notFound("business");
  return { staff: staffMember(staff, staff.role, true), business: businessView(business, staff.role, app.clock.now()) };
}

/** Verifies any email-link token and signs the staff member in; returns the session and cookie. */
export function verifyEmailLink(app: App, token: string, secure: boolean): { session: S["Session"]; cookie: string } {
  const rec = consumeToken(app, token, ["sign-in", "sign-up", "invite-email"]);
  if (!rec) throw unauthenticated("invalid or expired link");
  const now = app.clock.now();
  let staff: StaffRec | undefined;

  if (rec.kind === "sign-in") staff = app.store.staff.get(rec.data["staffId"] ?? "");

  if (rec.kind === "sign-up") {
    const email = rec.data["email"] ?? "";
    staff = staffByEmail(app, email);
    if (!staff) {
      const businessId = newId("biz");
      app.store.businesses.set(businessId, { id: businessId, name: rec.data["businessName"] ?? "", plan: freePlan(), attrs: {}, createdAt: now });
      const locale = localeOf(rec.data["locale"]);
      staff = { id: newId("stf"), businessId, role: "owner", displayName: email.split("@")[0] ?? email, email, locale, attrs: {}, createdAt: now, passkeys: [] };
      app.store.staff.set(staff.id, staff);
      log.info("business signed up", { businessId, staffId: staff.id, locale });
      linkAfterSignUp(app, staff, rec.data);
    }
  }

  if (rec.kind === "invite-email") {
    const invite = consumeToken(app, rec.data["invite"] ?? "", ["invite"]);
    if (!invite) throw unauthenticated("the invite is no longer valid");
    const email = rec.data["email"] ?? "";
    if (staffByEmail(app, email)) throw invalid("email", "this email already belongs to a staff member");
    const locationIds = invite.data["locationIds"];
    staff = {
      id: newId("stf"),
      businessId: invite.data["businessId"] ?? "",
      role: invite.data["role"] === "owner" ? "owner" : "cashier",
      ...(locationIds ? { locationIds: locationIds.split(",") } : {}),
      displayName: rec.data["displayName"] ?? email,
      email,
      locale: localeOf(rec.data["locale"]),
      attrs: {},
      createdAt: now,
      passkeys: [],
    };
    app.store.staff.set(staff.id, staff);
    log.info("invite accepted", { businessId: staff.businessId, staffId: staff.id, role: staff.role, locale: staff.locale });
  }

  if (!staff) throw unauthenticated("staff member no longer exists");
  return { session: session(app, staff), cookie: startSession(app, staff, secure) };
}

export function currentSession(app: App, caller: StaffCaller): S["Session"] {
  return session(app, caller.staff);
}

export function signInPasskeyOwner(app: App, staff: StaffRec, secure: boolean): { session: S["Session"]; cookie: string } {
  return { session: session(app, staff), cookie: startSession(app, staff, secure) };
}

export function invite(app: App, caller: StaffCaller, input: S["StaffInviteInput"]): S["StaffInvite"] {
  (input.locationIds ?? []).forEach((id, i) => {
    const l = app.store.locations.get(id);
    if (!l || l.businessId !== caller.business.id || l.archived) throw notFound(`location (locationIds.${i})`);
  });
  const token = issueToken(app, "invite", inviteTtlMs, {
    businessId: caller.business.id,
    role: input.role,
    locationIds: input.locationIds?.join(","),
    inviterId: caller.staff.id,
    locale: caller.staff.locale,
  });
  log.info("invite created", { businessId: caller.business.id, role: input.role });
  return { inviteUrl: `${app.config.adminAppUrl}/invite/${token.token}`, expiresAt: new Date(token.expiresAt).toISOString() };
}

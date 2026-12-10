import { clearCookie, staffCookie } from "../platform/cookies.ts";
import { accepted, type Handlers, noContent, ok } from "../platform/http.ts";
import type { S, StaffRec } from "../store/store.ts";
import { staffOf } from "../services/access.ts";
import { acceptInvite, currentSession, emailLink, signInPasskeyOwner, signUp, verifyEmailLink } from "../services/auth.ts";
import { authenticationOptions, passkeyView, registrationOptions, verifyAuthentication, verifyRegistration } from "../services/passkeys.ts";
import { completeStaff, staffIdentities, startStaff, unlinkStaff } from "../services/social.ts";

export const authHandlers: Handlers = {
  authSignUp: ({ app, body }) => {
    signUp(app, body as S["SignUpInput"]);
    return accepted();
  },
  authEmailLink: ({ app, body }) => {
    emailLink(app, body as S["EmailInput"]);
    return accepted();
  },
  authInviteAccept: ({ app, body }) => {
    acceptInvite(app, body as S["InviteAcceptInput"]);
    return accepted();
  },
  authEmailLinkVerify: ({ app, body, secure }) => {
    const { session, cookie } = verifyEmailLink(app, (body as S["TokenInput"]).token, secure);
    return { status: 200, body: session, cookies: [cookie] };
  },
  authLogout: (ctx) => {
    staffOf(ctx);
    ctx.app.store.sessions.delete(ctx.cookies[staffCookie] ?? "");
    return noContent([clearCookie(staffCookie, ctx.secure)]);
  },
  getSession: (ctx) => ok(currentSession(ctx.app, staffOf(ctx))),
  authSocialStart: (ctx) => startStaff(ctx, ctx.params["provider"] ?? "", ctx.body as S["SocialStaffStartInput"]),
  authSocialComplete: (ctx) => completeStaff(ctx, ctx.body as S["SocialCompleteInput"]),
  getStaffSocial: (ctx) => ok(staffIdentities(ctx)),
  authSocialUnlink: (ctx) => {
    unlinkStaff(ctx, ctx.params["provider"] ?? "");
    return noContent();
  },
  authPasskeyRegisterOptions: async (ctx) => {
    const { staff } = staffOf(ctx);
    return ok(await registrationOptions(ctx.app, "staff-register", { id: staff.id, name: staff.email ?? staff.displayName, passkeys: staff.passkeys }, ctx.origin));
  },
  authPasskeyRegisterVerify: async (ctx) => {
    const { staff } = staffOf(ctx);
    const passkey = await verifyRegistration(ctx.app, "staff-register", staff.id, ctx.body as S["PasskeyVerifyInput"]);
    staff.passkeys.push(passkey);
    return ok(passkeyView(passkey));
  },
  authPasskeyLoginOptions: async (ctx) => ok(await authenticationOptions(ctx.app, "staff-login", ctx.origin)),
  authPasskeyLoginVerify: async (ctx) => {
    let owner: StaffRec | undefined;
    await verifyAuthentication(ctx.app, "staff-login", ctx.body as S["PasskeyVerifyInput"], (id) => {
      for (const s of ctx.app.store.staff.values()) {
        const p = s.passkeys.find((k) => k.id === id);
        if (p) {
          owner = s;
          return p;
        }
      }
      return undefined;
    });
    if (!owner) throw new Error("verified passkey without an owner");
    const { session, cookie } = signInPasskeyOwner(ctx.app, owner, ctx.secure);
    return { status: 200, body: session, cookies: [cookie] };
  },
};

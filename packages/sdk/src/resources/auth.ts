import type { CommandOptions } from "./commands.ts";
import { type Context, enc } from "./context.ts";
import type { Body, Ok, QueryOf } from "./types.ts";

/** Staff sign-in. Email endpoints always answer 202 so addresses cannot be probed. */
export function auth({ t }: Context) {
  return {
    signUp: (input: Body<"authSignUp">): Promise<void> => t.request("POST", "/auth/sign-up", { body: input }),
    emailLink: (input: Body<"authEmailLink">): Promise<void> => t.request("POST", "/auth/email-link", { body: input }),
    verifyEmailLink: (input: Body<"authEmailLinkVerify">): Promise<Ok<"authEmailLinkVerify">> =>
      t.request("POST", "/auth/email-link/verify", { body: input }),
    passkeyRegisterOptions: (): Promise<Ok<"authPasskeyRegisterOptions">> => t.request("POST", "/auth/passkey/register/options"),
    passkeyRegisterVerify: (input: Body<"authPasskeyRegisterVerify">): Promise<Ok<"authPasskeyRegisterVerify">> =>
      t.request("POST", "/auth/passkey/register/verify", { body: input }),
    passkeyLoginOptions: (): Promise<Ok<"authPasskeyLoginOptions">> => t.request("POST", "/auth/passkey/login/options"),
    passkeyLoginVerify: (input: Body<"authPasskeyLoginVerify">): Promise<Ok<"authPasskeyLoginVerify">> =>
      t.request("POST", "/auth/passkey/login/verify", { body: input }),
    /** Accept a staff invite (valid 7 days); a sign-in link is sent to the email. */
    acceptInvite: (input: Body<"authInviteAccept">): Promise<void> => t.request("POST", "/auth/invite/accept", { body: input }),
    /** Turns the Weekly email off by the token of the email; no session needed, a repeat is fine. */
    unsubscribeWeeklyEmail: (query: QueryOf<"unsubscribeWeeklyEmail">): Promise<void> => t.request("POST", "/weekly-email/unsubscribe", { query }),
    logout: (): Promise<void> => t.request("POST", "/auth/logout"),
    /** Current staff member and business; UNAUTHENTICATED without a session. */
    session: (): Promise<Ok<"getSession">> => t.request("GET", "/auth/session"),
    /** Social sign-in, sign-up and Linked accounts (providers: `meta().socialProviders`). */
    social: {
      /** Returns the provider page to send the browser to; sets the `ncf_social` binding cookie. */
      start: (provider: string, input: Body<"authSocialStart">): Promise<Ok<"authSocialStart">> =>
        t.request("POST", `/auth/social/${enc(provider)}/start`, { body: input }),
      /** `state` and the other callback parameters of `/social/<provider>`; reuse the key to retry. */
      complete: (input: Body<"authSocialComplete">, o: CommandOptions = {}): Promise<Ok<"authSocialComplete">> =>
        t.request("POST", "/auth/social/complete", { body: input, ...(o.idempotencyKey ? { idempotencyKey: o.idempotencyKey } : {}) }),
      list: (): Promise<Ok<"getStaffSocial">> => t.request("GET", "/auth/social"),
      unlink: (provider: string): Promise<void> => t.request("DELETE", `/auth/social/${enc(provider)}`),
    },
  };
}

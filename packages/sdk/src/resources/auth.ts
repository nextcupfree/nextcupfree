import type { Context } from "./context.ts";
import type { Body, Ok } from "./types.ts";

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
    logout: (): Promise<void> => t.request("POST", "/auth/logout"),
    /** Current staff member and business; UNAUTHENTICATED without a session. */
    session: (): Promise<Ok<"getSession">> => t.request("GET", "/auth/session"),
  };
}

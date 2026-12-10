// Public API of the social slice: sign-in, sign-up and Linked accounts through providers.
export { LinkedAccounts } from "./LinkedAccounts.tsx";
export { SocialSignIn } from "./SocialSignIn.tsx";
export { SocialSignUp } from "./SocialSignUp.tsx";
export type { StartInput as SocialStartInput } from "./social.ts";

/** `/social/:provider` page, loaded on demand. */
export const lazySocialCallbackPage = async () => ({ Component: (await import("./SocialCallbackPage.tsx")).SocialCallbackPage });

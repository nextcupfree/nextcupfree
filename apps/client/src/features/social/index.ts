export { LinkAccount } from "./LinkAccount.tsx";
export { RestoreWithAccount } from "./RestoreWithAccount.tsx";
export { SocialNotice } from "./SocialNotice.tsx";
export { providerName, useStartSocial } from "./social.ts";
export { socialMessages } from "./messages.ts";

/** `/social/:provider` page, loaded on demand. */
export const lazySocialCallbackPage = async () => ({ Component: (await import("./SocialCallbackPage.tsx")).SocialCallbackPage });

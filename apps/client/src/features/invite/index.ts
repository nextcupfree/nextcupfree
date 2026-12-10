/** `/invite` page, loaded on demand. */
export const lazyInvitePage = async () => ({ Component: (await import("./InvitePage.tsx")).InvitePage });

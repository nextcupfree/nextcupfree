/** `/claim` page, loaded on demand. */
export const lazyClaimPage = async () => ({ Component: (await import("./ClaimPage.tsx")).ClaimPage });

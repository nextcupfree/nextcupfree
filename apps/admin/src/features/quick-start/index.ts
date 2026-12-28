// Public API of the quick-start slice: the Owner's guided start. The page is loaded lazily.
export const lazyQuickStartPage = async () => ({ Component: (await import("./QuickStartPage.tsx")).QuickStartPage });

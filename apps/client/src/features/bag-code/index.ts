/** `/bag` page, loaded on demand. */
export const lazyBagCodePage = async () => ({ Component: (await import("./BagCodePage.tsx")).BagCodePage });

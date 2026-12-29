// Public API of the came-back slice.

/** `/reports/came-back` page (Owner), loaded on demand. */
export const lazyCameBackPage = async () => ({ Component: (await import("./CameBackPage.tsx")).CameBackPage });

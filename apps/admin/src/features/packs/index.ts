// Public API of the packs slice.
export { PacksBlock, type PacksBlockProps } from "./PacksBlock.tsx";

/** `/packs` page (Owner), loaded on demand. */
export const lazyPacksPage = async () => ({ Component: (await import("./PacksPage.tsx")).PacksPage });

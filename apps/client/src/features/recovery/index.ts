export { RecoverySection } from "./RecoverySection.tsx";

/** `/recover` page, loaded on demand. */
export const lazyRecoverPage = async () => ({ Component: (await import("./RecoverPage.tsx")).RecoverPage });

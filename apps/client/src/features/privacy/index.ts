export type { DeletedState } from "./DeleteData.tsx";

/** `/settings` and `/privacy` pages, loaded on demand. */
export const lazySettingsPage = async () => ({ Component: (await import("./SettingsPage.tsx")).SettingsPage });
export const lazyPolicyPage = async () => ({ Component: (await import("./PolicyPage.tsx")).PolicyPage });

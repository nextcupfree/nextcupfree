export { InstallAppButton } from "./InstallAppButton.tsx";
export { listenForInstallPrompt } from "./install-prompt.ts";
export { InstalledAppHint } from "./InstalledAppHint.tsx";
export { InstallPanel } from "./InstallPanel.tsx";
/** `/scan` page, loaded on demand (pulls in the camera scanner). */
export const lazyScanRoute = async () => ({ Component: (await import("./ScanRoute.tsx")).ScanRoute });
export { useClaimInstall, type ClaimState } from "./useClaimInstall.ts";

import { createBrowserRouter, type RouteObject } from "react-router";
import { CardPage } from "../features/card/index.ts";
import { ScanRoute } from "../features/install/index.ts";
import { MyCardsPage } from "../features/my-cards/index.ts";
import { PolicyPage, SettingsPage } from "../features/privacy/index.ts";
import { RecoverPage } from "../features/recovery/index.ts";
import { ConfirmPage } from "../features/redemption/index.ts";
import { ScanPage } from "../features/scan/index.ts";
import { ErrorBoundary } from "./ErrorBoundary.tsx";
import { Layout } from "./Layout.tsx";
import { NotFound } from "./NotFound.tsx";

/** All guest routes. Pages come from the slices' public `index.ts` only. */
export const routes: RouteObject[] = [
  {
    element: <Layout />,
    errorElement: <ErrorBoundary />,
    children: [
      { index: true, element: <MyCardsPage /> },
      { path: "q/:registerCode", element: <ScanPage /> },
      { path: "scan", element: <ScanRoute /> },
      { path: "cards/:businessId", element: <CardPage /> },
      { path: "redemptions/:redemptionId", element: <ConfirmPage /> },
      { path: "recover", element: <RecoverPage /> },
      { path: "settings", element: <SettingsPage /> },
      { path: "privacy", element: <PolicyPage /> },
      { path: "*", element: <NotFound /> },
    ],
  },
];

export function createAppRouter() {
  return createBrowserRouter(routes);
}

export type AppRouter = ReturnType<typeof createAppRouter>;

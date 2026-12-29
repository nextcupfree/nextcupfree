import { createBrowserRouter, type RouteObject } from "react-router";
import { CardPage } from "../features/card/index.ts";
import { lazyBagCodePage } from "../features/bag-code/index.ts";
import { lazyClaimPage } from "../features/claim/index.ts";
import { lazyScanRoute } from "../features/install/index.ts";
import { lazyInvitePage } from "../features/invite/index.ts";
import { MyCardsPage } from "../features/my-cards/index.ts";
import { lazyPolicyPage, lazySettingsPage } from "../features/privacy/index.ts";
import { lazyRecoverPage } from "../features/recovery/index.ts";
import { ConfirmPage } from "../features/redemption/index.ts";
import { ScanPage } from "../features/scan/index.ts";
import { lazySocialCallbackPage } from "../features/social/index.ts";
import { Spinner } from "@nextcupfree/ui";
import { ErrorBoundary } from "./ErrorBoundary.tsx";
import { Layout } from "./Layout.tsx";
import { NotFound } from "./NotFound.tsx";

/**
 * All guest routes. Pages come from the slices' public `index.ts` only.
 * The scanner, recovery, social sign-in callback, Card import claim, Bag code, Referral link, settings and policy pages are split out of the main bundle (`lazy`).
 */
export const routes: RouteObject[] = [
  {
    element: <Layout />,
    errorElement: <ErrorBoundary />,
    // Shown only when the app opens directly on a lazy page, until its code arrives.
    hydrateFallbackElement: <Spinner />,
    children: [
      { index: true, element: <MyCardsPage /> },
      { path: "q/:registerCode", element: <ScanPage /> },
      { path: "scan", lazy: lazyScanRoute },
      { path: "cards/:businessId", element: <CardPage /> },
      { path: "redemptions/:redemptionId", element: <ConfirmPage /> },
      { path: "recover", lazy: lazyRecoverPage },
      { path: "bag", lazy: lazyBagCodePage },
      { path: "claim", lazy: lazyClaimPage },
      { path: "invite", lazy: lazyInvitePage },
      { path: "social/:provider", lazy: lazySocialCallbackPage },
      { path: "settings", lazy: lazySettingsPage },
      { path: "privacy", lazy: lazyPolicyPage },
      { path: "*", element: <NotFound /> },
    ],
  },
];

export function createAppRouter() {
  return createBrowserRouter(routes);
}

export type AppRouter = ReturnType<typeof createAppRouter>;

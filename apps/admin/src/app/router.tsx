import { Spinner } from "@nextcupfree/ui";
import { createBrowserRouter, type RouteObject } from "react-router";
import { ErrorBoundary } from "./ErrorBoundary.tsx";
import { RedirectSignedIn, RequireOwner, RequireSession } from "./guards.tsx";
import { HomeRedirect } from "./HomeRedirect.tsx";
import { Layout } from "./Layout.tsx";
import { NotFound } from "./NotFound.tsx";

/**
 * All admin routes. Pages come from the slices' public `index.ts` only.
 * Owner pages are split out of the main bundle (`lazy`): a Cashier never needs them.
 */
export const routes: RouteObject[] = [
  {
    element: <Layout />,
    errorElement: <ErrorBoundary />,
    // Shown only when the app opens directly on a lazy page, until its code arrives.
    hydrateFallbackElement: <Spinner />,
    children: [
      {
        element: <RedirectSignedIn />,
        children: [],
      },
      {
        element: <RequireSession />,
        children: [
          { index: true, element: <HomeRedirect /> },
          {
            element: <RequireOwner />,
            children: [],
          },
        ],
      },
      { path: "*", element: <NotFound /> },
    ],
  },
];

export function createAppRouter() {
  return createBrowserRouter(routes);
}

export type AppRouter = ReturnType<typeof createAppRouter>;

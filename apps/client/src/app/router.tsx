import { createBrowserRouter, type RouteObject } from "react-router";
import { ErrorBoundary } from "./ErrorBoundary.tsx";
import { Layout } from "./Layout.tsx";
import { NotFound } from "./NotFound.tsx";

/** All guest routes. Pages come from the slices' public `index.ts` only. */
export const routes: RouteObject[] = [
  {
    element: <Layout />,
    errorElement: <ErrorBoundary />,
    children: [{ path: "*", element: <NotFound /> }],
  },
];

export function createAppRouter() {
  return createBrowserRouter(routes);
}

export type AppRouter = ReturnType<typeof createAppRouter>;

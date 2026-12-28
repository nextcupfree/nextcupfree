// The guest app inside another page (`apps/demo`): the same screens and routes, but the page gives
// the server connection, and there is no address bar, service worker, install prompt or saved cards.
import type { Locale } from "@nextcupfree/ui";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { AppProviders } from "./app/App.tsx";
import { createAppClient } from "./app/protocol-watch.ts";
import { routes } from "./app/router.tsx";
import { clickUrl } from "./sw/notifications.ts";

export type EmbedOptions = { fetch: typeof fetch; locale: Locale; path: string };
export type EmbeddedGuestApp = {
  /** Opens the page behind a tapped notification, as the service worker does. */
  openNotification: (payload: unknown) => void;
};

export function mountGuestApp(root: Element, { fetch, locale, path }: EmbedOptions): EmbeddedGuestApp {
  // Read by the first requests, before React sets it.
  root.ownerDocument.documentElement.lang = locale;
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  createRoot(root).render(
    <StrictMode>
      <AppProviders client={createAppClient({ fetch })} locale={locale} offline={false}>
        <RouterProvider router={router} />
      </AppProviders>
    </StrictMode>,
  );
  return { openNotification: (payload) => void router.navigate(clickUrl(payload, window.location.origin)) };
}

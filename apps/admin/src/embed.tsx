// Mirrors apps/client/src/embed.tsx; keep behavior in sync.
// The admin app inside another page (`apps/demo`): the same screens and routes, but the page gives
// the server connection, and there is no address bar.
import type { Locale } from "@nextcupfree/ui";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { AppProviders } from "./app/App.tsx";
import { setActiveLocale } from "./app/locale.ts";
import { createAppClient } from "./app/protocol-watch.ts";
import { routes } from "./app/router.tsx";

export type EmbedOptions = { fetch: typeof fetch; locale: Locale; path: string };

export function mountAdminApp(root: Element, { fetch, locale, path }: EmbedOptions): void {
  setActiveLocale(locale);
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  createRoot(root).render(
    <StrictMode>
      <AppProviders client={createAppClient({ fetch })} locale={locale}>
        <RouterProvider router={router} />
      </AppProviders>
    </StrictMode>,
  );
}

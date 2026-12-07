import { act, screen, waitFor } from "@testing-library/react";
import type { RouteObject } from "react-router";
import { describe, expect, it } from "vitest";
import { rememberRegister } from "../shared/current-register.ts";
import { cashierSession, fakeServer, location, ownerSession, renderApp } from "../test-utils.tsx";
import { RedirectSignedIn, RequireOwner, RequireSession } from "./guards.tsx";
import { HomeRedirect } from "./HomeRedirect.tsx";
import { Layout } from "./Layout.tsx";
import { unauthenticatedEvent } from "./protocol-watch.ts";

const page = (name: string) => <h1>{name}</h1>;

/** The real guard structure with stand-in pages. */
const testRoutes: RouteObject[] = [
  {
    element: <Layout />,
    children: [
      { element: <RedirectSignedIn />, children: [{ path: "sign-in", element: page("sign-in page") }] },
      {
        element: <RequireSession />,
        children: [
          { index: true, element: <HomeRedirect /> },
          { path: "registers", element: page("registers page") },
          { path: "registers/:registerId", element: page("register page") },
          { element: <RequireOwner />, children: [{ path: "setup", element: page("setup page") }] },
        ],
      },
    ],
  },
];

describe("session and guards", () => {
  it("sends an anonymous visitor to sign-in", async () => {
    renderApp({ route: "/registers", routes: testRoutes });
    expect(await screen.findByRole("heading", { name: "sign-in page" })).toBeTruthy();
  });

  it("loads the session from the server", async () => {
    const server = fakeServer({ "GET /auth/session": () => ({ body: ownerSession() }) });
    renderApp({ route: "/registers", routes: testRoutes, server });
    expect(await screen.findByRole("heading", { name: "registers page" })).toBeTruthy();
    expect(screen.getByText("Кофейня A")).toBeTruthy();
  });

  it("keeps a Cashier out of Owner pages", async () => {
    renderApp({ route: "/setup", routes: testRoutes, session: cashierSession() });
    expect(await screen.findByRole("heading", { name: "registers page" })).toBeTruthy();
  });

  it("skips sign-in for a signed-in Staff member", async () => {
    renderApp({ route: "/sign-in", routes: testRoutes, session: cashierSession() });
    expect(await screen.findByRole("heading", { name: "registers page" })).toBeTruthy();
  });

  it("returns to sign-in when the session is lost", async () => {
    renderApp({ route: "/registers", routes: testRoutes, session: ownerSession() });
    await screen.findByRole("heading", { name: "registers page" });
    act(() => {
      window.dispatchEvent(new Event(unauthenticatedEvent));
    });
    expect(await screen.findByRole("heading", { name: "sign-in page" })).toBeTruthy();
  });
});

describe("home redirect", () => {
  it("opens the remembered Register", async () => {
    rememberRegister("reg_7");
    const { router } = renderApp({ route: "/", routes: testRoutes, session: cashierSession() });
    await screen.findByRole("heading", { name: "register page" });
    expect(router.state.location.pathname).toBe("/registers/reg_7");
  });

  it("sends a new Owner without Locations to setup", async () => {
    renderApp({ route: "/", routes: testRoutes, session: ownerSession() });
    expect(await screen.findByRole("heading", { name: "setup page" })).toBeTruthy();
  });

  it("sends an Owner with Locations to the Register picker", async () => {
    const server = fakeServer({ "GET /entities/location": () => ({ body: { items: [location()] } }) });
    renderApp({ route: "/", routes: testRoutes, session: ownerSession(), server });
    expect(await screen.findByRole("heading", { name: "registers page" })).toBeTruthy();
  });

  it("sends a Cashier to the Register picker", async () => {
    renderApp({ route: "/", routes: testRoutes, session: cashierSession() });
    expect(await screen.findByRole("heading", { name: "registers page" })).toBeTruthy();
  });
});

describe("navigation", () => {
  const labels = async () => {
    const nav = await screen.findByRole("navigation", { name: "Main navigation" });
    return Array.from(nav.querySelectorAll("a")).map((a) => a.textContent);
  };

  it("shows every section to the Owner", async () => {
    renderApp({ route: "/registers", routes: testRoutes, session: ownerSession() });
    expect(await labels()).toEqual(["Register", "Setup", "Program", "Cashiers", "Operation log", "Account"]);
  });

  it("shows the Cashier only their sections", async () => {
    renderApp({ route: "/registers", routes: testRoutes, session: cashierSession() });
    expect(await labels()).toEqual(["Register", "Operation log", "Account"]);
  });

  it("has no navigation before sign-in", async () => {
    renderApp({ route: "/sign-in", routes: testRoutes });
    await screen.findByRole("heading", { name: "sign-in page" });
    await waitFor(() => expect(screen.queryByRole("navigation")).toBeNull());
  });
});

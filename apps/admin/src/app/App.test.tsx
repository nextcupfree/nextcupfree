import { act, screen, waitFor } from "@testing-library/react";
import type { RouteObject } from "react-router";
import { describe, expect, it } from "vitest";
import { rememberRegister } from "../shared/current-register.ts";
import { cashierSession, errorBody, fakeServer, location, ownerSession, renderApp, renderWithProviders } from "../test-utils.tsx";
import { RedirectSignedIn, RequireOwner, RequireSession } from "./guards.tsx";
import { HomeRedirect } from "./HomeRedirect.tsx";
import { Layout } from "./Layout.tsx";
import { unauthenticatedEvent } from "./protocol-watch.ts";
import type { Session } from "../shared/types.ts";
import { useSession } from "./session.tsx";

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
          { element: <RequireOwner />, children: [{ path: "setup", element: page("setup page") }, { path: "quick-start", element: page("quick start page") }] },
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

  it("keeps a Cashier out of the Statistics page", async () => {
    const { router } = renderApp({ route: "/reports", session: cashierSession() });
    await waitFor(() => expect(router.state.location.pathname).toBe("/registers"));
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

  it("sends a new Owner without Locations to the Quick start", async () => {
    renderApp({ route: "/", routes: testRoutes, session: ownerSession() });
    expect(await screen.findByRole("heading", { name: "quick start page" })).toBeTruthy();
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
    expect(await labels()).toEqual(["Register", "Setup", "Program", "Card imports", "Bag codes", "Prepaid packs", "Cashiers", "Broadcasts", "Surveys", "Partners", "Statistics", "Feedback", "Plan", "Operation log", "Account"]);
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

describe("trial banner", () => {
  const inDays = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000 - 60_000).toISOString();
  const trialSession = (session: Session, endsAt = inDays(3)): Session => ({
    ...session,
    business: { ...session.business, plan: { id: "trial", features: ["broadcasts", "reminders"], quotas: {} }, trial: { status: "active", endsAt } },
  });

  it("shows the Owner the days left of the Trial with a link to the plan", async () => {
    renderApp({ route: "/registers", routes: testRoutes, session: trialSession(ownerSession()) });
    const banner = await screen.findByText(/Trial: 3 days left/);
    expect(banner).toBeTruthy();
    expect(screen.getByRole("link", { name: "About the plan" }).getAttribute("href")).toBe("/plan");
  });

  it("is hidden for a Cashier and outside the Trial", async () => {
    renderApp({ route: "/registers", routes: testRoutes, session: trialSession(cashierSession()) });
    await screen.findByRole("heading", { name: "registers page" });
    expect(screen.queryByText(/Trial:/)).toBeNull();
  });

  it("is hidden on the free plan", async () => {
    renderApp({ route: "/registers", routes: testRoutes, session: ownerSession() });
    await screen.findByRole("heading", { name: "registers page" });
    expect(screen.queryByText(/Trial:/)).toBeNull();
  });
});

describe("session races", () => {
  function Probe() {
    const { state, signedIn } = useSession();
    return (
      <>
        <p>status: {state.status}</p>
        <button onClick={() => signedIn(ownerSession())}>sign in</button>
      </>
    );
  }

  it("keeps a fresh sign-in when the startup session check answers later", async () => {
    let answer: (reply: { status: number; body: unknown }) => void = () => undefined;
    const server = fakeServer({ "GET /auth/session": () => new Promise((resolve) => (answer = resolve)) });
    renderWithProviders(<Probe />, { server });
    await waitFor(() => expect(server.find("GET /auth/session")).toHaveLength(1));
    act(() => screen.getByRole("button", { name: "sign in" }).click());
    expect(screen.getByText("status: signed-in")).toBeTruthy();
    await act(async () => {
      answer({ status: 401, body: errorBody("UNAUTHENTICATED") });
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(screen.getByText("status: signed-in")).toBeTruthy();
  });
});

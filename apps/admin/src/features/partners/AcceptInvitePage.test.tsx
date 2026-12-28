import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { cashierSession, errorBody, fakeServer, ownerSession, partner, renderApp, type Handler } from "../../test-utils.tsx";

const route = "/partners/accept?token=ptk_1";
const preview = { business: { id: "bus_2", name: "Пекарня B", branding: true, logoImageId: "img_logo" }, expiresAt: "2026-12-17T09:00:00Z" };

function server(extra: Record<string, Handler> = {}) {
  return fakeServer({
    "GET /partner-invites/ptk_1": () => ({ body: preview }),
    "POST /commands/partnerInvite.accept": () => ({ body: partner() }),
    "GET /entities/partner": () => ({ body: { items: [partner()] } }),
    ...extra,
  });
}

const accept = async () => userEvent.click(await screen.findByRole("button", { name: "Accept" }));

describe("AcceptInvitePage", () => {
  it("shows the inviting business and accepts the partnership", async () => {
    const s = server();
    const { router } = renderApp({ route, session: ownerSession(), server: s });
    expect(await screen.findByRole("heading", { name: "Partner invitation" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Пекарня B logo" }).getAttribute("src")).toContain("/images/img_logo");
    expect(screen.getByText(/Пекарня B invites you to become partners/)).toBeTruthy();
    expect(screen.getByText(/^Valid until/)).toBeTruthy();
    await accept();
    await waitFor(() => expect(router.state.location.pathname).toBe("/partners"));
    expect(s.find("POST /commands/partnerInvite.accept")[0]?.body).toEqual({ token: "ptk_1" });
    expect(s.find("POST /commands/partnerInvite.accept")[0]?.headers.get("Idempotency-Key")).toBeTruthy();
    expect(await screen.findByText("Пекарня B is now your partner. Write an offer for their guests.")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Пекарня B" })).toBeTruthy();
  });

  it("shows no logo when the inviter has no branding", async () => {
    renderApp({ route, session: ownerSession(), server: server({ "GET /partner-invites/ptk_1": () => ({ body: { ...preview, business: { ...preview.business, branding: false } } }) }) });
    await screen.findByRole("heading", { name: "Partner invitation" });
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("explains a link that no longer works", async () => {
    const s = server({ "GET /partner-invites/ptk_1": () => ({ status: 404, body: errorBody("NOT_FOUND") }) });
    renderApp({ route, session: ownerSession(), server: s });
    expect(await screen.findByText(/This link no longer works/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
  });

  it("explains a missing token without asking the server", async () => {
    const s = server();
    renderApp({ route: "/partners/accept", session: ownerSession(), server: s });
    expect(await screen.findByText(/This link no longer works/)).toBeTruthy();
    expect(s.find("GET /partner-invites/ptk_1")).toHaveLength(0);
  });

  it.each([
    ["unknown", 400, errorBody("VALIDATION_FAILED", { field: "token", reason: "unknown" }), /This link no longer works/],
    ["own", 400, errorBody("VALIDATION_FAILED", { field: "token", reason: "own" }), /This is your own business's link/],
    ["exists", 400, errorBody("VALIDATION_FAILED", { field: "token", reason: "exists" }), /You are already partners with Пекарня B/],
    ["own quota", 409, errorBody("QUOTA_EXCEEDED", { quota: "partners.max", limit: 2 }), /You already have 2 partners, the plan limit/],
    ["partner's quota", 409, errorBody("QUOTA_EXCEEDED", { quota: "partners.max", side: "partner" }), /Пекарня B already has the most partners its plan allows/],
  ])("maps the refusal %s", async (_name, status, body, text) => {
    const { router } = renderApp({ route, session: ownerSession(), server: server({ "POST /commands/partnerInvite.accept": () => ({ status, body }) }) });
    await accept();
    expect(await screen.findByText(text)).toBeTruthy();
    expect(router.state.location.pathname).toBe("/partners/accept");
  });

  it("links to the plan when the own quota is reached", async () => {
    renderApp({ route, session: ownerSession(), server: server({ "POST /commands/partnerInvite.accept": () => ({ status: 409, body: errorBody("QUOTA_EXCEEDED", { quota: "partners.max", limit: 2 }) }) }) });
    await accept();
    expect((await screen.findByRole("link", { name: "About the plan" })).getAttribute("href")).toBe("/plan");
  });

  it("is only for an Owner: a Cashier is told so and nothing is asked", async () => {
    const s = server();
    renderApp({ route, session: cashierSession(), server: s });
    expect(await screen.findByText(/Only the business owner can accept a partnership/)).toBeTruthy();
    expect(s.find("GET /partner-invites/ptk_1")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
  });

  it("sends a signed-out Owner to sign in and brings them back", async () => {
    const first = renderApp({ route, session: null, server: server() });
    await waitFor(() => expect(first.router.state.location.pathname).toBe("/sign-in"));
    cleanup();

    // The emailed sign-in link opens later, maybe in another tab.
    const s = server({ "POST /auth/email-link/verify": () => ({ body: ownerSession() }) });
    const { router } = renderApp({ route: "/sign-in?token=tok_0123456789abcdef", server: s });
    await waitFor(() => expect(router.state.location.pathname).toBe("/partners/accept"));
    expect(router.state.location.search).toBe("?token=ptk_1");
    expect(await screen.findByRole("button", { name: "Accept" })).toBeTruthy();
  });

  it("goes home as usual after a later sign-in", async () => {
    const first = renderApp({ route, session: null, server: server() });
    await waitFor(() => expect(first.router.state.location.pathname).toBe("/sign-in"));
    cleanup();
    const s = server({ "POST /auth/email-link/verify": () => ({ body: ownerSession() }) });
    const second = renderApp({ route: "/sign-in?token=tok_0123456789abcdef", server: s });
    await waitFor(() => expect(second.router.state.location.pathname).toBe("/partners/accept"));
    cleanup();

    // The return path is used once.
    const third = renderApp({ route: "/", session: ownerSession(), server: server() });
    await waitFor(() => expect(third.router.state.location.pathname).toBe("/quick-start"));
  });
});

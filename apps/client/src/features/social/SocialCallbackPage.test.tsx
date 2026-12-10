import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { card, errorBody, fakeServer, meta, renderApp, type Handler } from "../../test-utils.tsx";

// The page remembers each state's request, so every test signs in with its own.
let n = 0;
let state = "";
const callback = (provider = "telegram") => {
  n += 1;
  state = `st_${String(n).padStart(29, "0")}`;
  return `/social/${provider}?state=${state}&code=abc`;
};

function server(complete: Handler) {
  return fakeServer({
    "GET /meta": () => ({ body: { ...meta, socialProviders: ["telegram", "yandex", "vk", "google", "apple"] } }),
    "GET /guest/recovery": () => ({ body: { passkeys: [], social: [{ provider: "telegram", linkedAt: "2026-12-10T10:00:00Z" }] } }),
    "GET /guest/cards": () => ({ body: { cards: [card()] } }),
    "POST /guest/recovery/social/complete": complete,
  });
}

const refusal = (field: string, reason: string) => () => ({ status: 400, body: { error: { code: "VALIDATION_FAILED", message: "x", details: { field, reason } } } });

describe("SocialCallbackPage", () => {
  it("links the account and returns to the card", async () => {
    const srv = server(() => ({ body: { outcome: "linked", returnTo: "/cards/bus_1", cards: [card()] } }));
    const { router } = renderApp({ route: callback(), server: srv });
    expect(await screen.findByText("Account linked: Telegram")).toBeTruthy();
    expect(router.state.location.pathname).toBe("/cards/bus_1");
    const [call] = srv.find("POST /guest/recovery/social/complete");
    expect(call?.body).toEqual({ state, params: { code: "abc" } });
    expect(call?.headers.get("Idempotency-Key")).toBeTruthy();
  });

  it("links an Apple account that came back through the server", async () => {
    const srv = server(() => ({ body: { outcome: "linked", returnTo: "/cards/bus_1", cards: [card()] } }));
    renderApp({ route: callback("apple"), server: srv });
    expect(await screen.findByText("Account linked: Apple")).toBeTruthy();
    expect(srv.find("POST /guest/recovery/social/complete")[0]?.body).toEqual({ state, params: { code: "abc" } });
  });

  it("restores the cards linked to the account", async () => {
    const srv = server(() => ({ body: { outcome: "joined", cards: [card()] } }));
    const { router } = renderApp({ route: callback("vk"), server: srv });
    expect(await screen.findByText("Your cards are restored.")).toBeTruthy();
    expect(router.state.location.pathname).toBe("/");
    expect(await screen.findByText("Кофейня A")).toBeTruthy();
  });

  it.each([
    ["provider", "notLinked", "This account is not linked to any cards yet. Link it on your old phone on a card, or restore your cards by email or passkey."],
    ["provider", "alreadyLinked", "Your cards already have another Telegram account. Unlink it in settings to link this one."],
    ["state", "invalid", "The sign-in has expired. Please try again."],
    ["params", "providerRejected", "That didn't work. Please try again."],
  ])("explains %s %s", async (field, reason, text) => {
    renderApp({ route: callback(), server: server(refusal(field, reason)) });
    expect(await screen.findByText(text)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to my cards" })).toBeTruthy();
  });

  it("does not call the server without a state", async () => {
    const srv = server(() => ({ body: {} }));
    renderApp({ route: "/social/telegram?code=abc", server: srv });
    expect(await screen.findByText("That didn't work. Please try again.")).toBeTruthy();
    expect(srv.find("POST /guest/recovery/social/complete")).toHaveLength(0);
  });

  it("retries with the same key when the provider is unavailable", async () => {
    let calls = 0;
    const srv = server(() => {
      calls += 1;
      return calls === 1 ? { status: 500, body: errorBody("INTERNAL") } : { body: { outcome: "joined", cards: [card()] } };
    });
    renderApp({ route: callback(), server: srv });
    await userEvent.click(await screen.findByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Your cards are restored.")).toBeTruthy();
    const keys = srv.find("POST /guest/recovery/social/complete").map((c) => c.headers.get("Idempotency-Key"));
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it("removes the provider's parameters from the address", async () => {
    const { router } = renderApp({ route: callback(), server: server(refusal("state", "invalid")) });
    await screen.findByText("The sign-in has expired. Please try again.");
    await waitFor(() => expect(router.state.location.search).toBe(""));
  });
});

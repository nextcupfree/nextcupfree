import { waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { card, cardsState, fakeServer, renderWithProviders } from "../../test-utils.tsx";
import { PushResync } from "./PushResync.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
  delete (navigator as { serviceWorker?: unknown }).serviceWorker;
});

describe("PushResync", () => {
  it("re-sends the existing subscription once, without consent", async () => {
    vi.stubGlobal("Notification", { permission: "granted" });
    const json = { endpoint: "https://push.example/sub", expirationTime: null, keys: { p256dh: "P", auth: "A" } };
    const registration = { pushManager: { getSubscription: async () => ({ toJSON: () => json }) } };
    Object.defineProperty(navigator, "serviceWorker", { value: { getRegistration: async () => registration }, configurable: true });
    const server = fakeServer({ "POST /guest/push-subscriptions": () => ({ body: { cards: [] } }) });
    renderWithProviders(<PushResync />, { server, cards: cardsState([card()]) });
    await waitFor(() => expect(server.find("POST /guest/push-subscriptions")).toHaveLength(1));
    expect(server.find("POST /guest/push-subscriptions")[0]?.body).toEqual({ subscription: json });
  });

  it("does nothing without permission", async () => {
    vi.stubGlobal("Notification", { permission: "default" });
    const server = fakeServer();
    renderWithProviders(<PushResync />, { server, cards: cardsState([card()]) });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(server.find("POST /guest/push-subscriptions")).toHaveLength(0);
  });
});

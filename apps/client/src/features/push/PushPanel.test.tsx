import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PlatformEnv } from "../../shared/platform.ts";
import { card, cardsState, customer, errorBody, fakeServer, meta, renderWithProviders } from "../../test-utils.tsx";
import { PushPanel } from "./PushPanel.tsx";

const android = "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1";
const telegram = `${android} Telegram-Android/11.5.3`;

function env(userAgent: string, overrides: Partial<PlatformEnv> = {}): PlatformEnv {
  return { userAgent, maxTouchPoints: 0, standalone: false, hasServiceWorker: true, hasPushManager: true, hasNotification: true, hasTelegramBridge: false, ...overrides };
}

const subscriptionJson = { endpoint: "https://push.example/sub", expirationTime: null, keys: { p256dh: "P", auth: "A" } };

/** Stubs Notification, the service worker registration and its PushManager. */
function installPush({ permission = "default" as NotificationPermission, grant = "granted" as NotificationPermission, existing = false } = {}) {
  const state = { permission };
  const requestPermission = vi.fn(async () => {
    state.permission = grant;
    return grant;
  });
  vi.stubGlobal("Notification", { get permission() { return state.permission; }, requestPermission });
  const subscription = { toJSON: () => subscriptionJson };
  const pushManager = { getSubscription: vi.fn(async () => (existing ? subscription : null)), subscribe: vi.fn(async () => subscription) };
  const registration = { pushManager };
  Object.defineProperty(navigator, "serviceWorker", { value: { ready: Promise.resolve(registration), getRegistration: async () => registration }, configurable: true });
  return { requestPermission, pushManager };
}

function serverWithSubscribe() {
  return fakeServer({
    "POST /guest/push-subscriptions": () => ({ body: { cards: [card({ customer: customer({ pushReady: true }), marketingConsent: true })] } }),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  delete (navigator as { serviceWorker?: unknown }).serviceWorker;
});

describe("PushPanel", () => {
  it("shows the consent switch for a push-ready Customer", () => {
    const ready = card({ customer: customer({ pushReady: true }), marketingConsent: true });
    renderWithProviders(<PushPanel card={ready} env={env(android)} />, { cards: cardsState([ready]) });
    expect(screen.getByText("🔔 Notifications on")).toBeTruthy();
    expect(screen.getByRole("switch", { name: "Receive offers and news from “Кофейня A”" }).getAttribute("aria-checked")).toBe("true");
  });

  it("renders nothing in an in-app browser (the global banner explains)", () => {
    const { container } = renderWithProviders(<PushPanel card={card()} env={env(telegram)} />);
    expect(container.textContent).toBe("");
  });

  it("explains a browser without Web Push", () => {
    renderWithProviders(<PushPanel card={card()} env={env(android, { hasPushManager: false })} />);
    expect(screen.getByText("Notifications are not available in this browser. Open the card in Chrome or Safari.")).toBeTruthy();
  });

  it("reports a server without a VAPID key", async () => {
    installPush();
    const server = fakeServer({ "GET /meta": () => ({ body: { ...meta, vapidPublicKey: undefined } }) });
    renderWithProviders(<PushPanel card={card()} env={env(android)} />, { server });
    expect(await screen.findByText("Notifications are not available yet.")).toBeTruthy();
  });

  it("enables the button only after the consent checkbox and subscribes with consent", async () => {
    const { requestPermission, pushManager } = installPush();
    const server = serverWithSubscribe();
    renderWithProviders(<PushPanel card={card()} env={env(android)} />, { server, cards: cardsState([card()]) });
    const button = screen.getByRole("button", { name: "Turn on notifications" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    await userEvent.click(screen.getByRole("checkbox", { name: "I agree to receive offers and news from “Кофейня A”" }));
    await userEvent.click(button);
    await waitFor(() => expect(server.find("POST /guest/push-subscriptions")).toHaveLength(1));
    expect(requestPermission).toHaveBeenCalledTimes(1);
    expect(pushManager.subscribe).toHaveBeenCalledWith(expect.objectContaining({ userVisibleOnly: true }));
    expect(server.find("POST /guest/push-subscriptions")[0]?.body).toEqual({
      subscription: subscriptionJson,
      consent: { businessId: "bus_1", textVersion: "marketing-v1" },
    });
  });

  it("reuses an existing subscription without a new permission prompt", async () => {
    const { requestPermission, pushManager } = installPush({ permission: "granted", existing: true });
    const server = serverWithSubscribe();
    renderWithProviders(<PushPanel card={card()} env={env(android)} />, { server, cards: cardsState([card()]) });
    await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.click(screen.getByRole("button", { name: "I agree" }));
    await waitFor(() => expect(server.find("POST /guest/push-subscriptions")).toHaveLength(1));
    expect(requestPermission).not.toHaveBeenCalled();
    expect(pushManager.subscribe).not.toHaveBeenCalled();
  });

  it("explains how to unblock denied notifications", async () => {
    installPush({ permission: "denied" });
    renderWithProviders(<PushPanel card={card()} env={env(android)} />);
    expect(await screen.findByText(/Notifications are blocked in the browser/)).toBeTruthy();
  });

  it("shows the denied hint when the guest refuses the prompt", async () => {
    installPush({ grant: "denied" });
    const server = serverWithSubscribe();
    renderWithProviders(<PushPanel card={card()} env={env(android)} />, { server });
    await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.click(screen.getByRole("button", { name: "Turn on notifications" }));
    expect(await screen.findByText(/Notifications are blocked in the browser/)).toBeTruthy();
    expect(server.find("POST /guest/push-subscriptions")).toHaveLength(0);
  });

  it("shows the install panel in an iOS browser tab", () => {
    renderWithProviders(<PushPanel card={card()} env={env(iphone, { hasPushManager: false })} installPanel={<p>install me</p>} />);
    expect(screen.getByText("install me")).toBeTruthy();
  });

  it("asks to update an installed iOS app without Web Push", () => {
    renderWithProviders(<PushPanel card={card()} env={env(iphone, { standalone: true, hasPushManager: false })} />);
    expect(screen.getByText("To receive notifications, update iOS to 16.4 or later.")).toBeTruthy();
  });

  it("withdraws the Marketing consent after a confirmation", async () => {
    const ready = card({ customer: customer({ pushReady: true }), marketingConsent: true });
    const server = fakeServer({
      "DELETE /guest/consents/bus_1": () => ({ status: 204 }),
      "GET /guest/cards": () => ({ body: { cards: [card()] } }),
    });
    renderWithProviders(<PushPanel card={ready} env={env(android)} />, { server, cards: cardsState([ready]) });
    await userEvent.click(screen.getByRole("switch"));
    expect(screen.getByText("Without notifications you cannot get a reward. Your balance stays.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Unsubscribe" }));
    await waitFor(() => expect(server.find("DELETE /guest/consents/bus_1")).toHaveLength(1));
    await waitFor(() => expect(server.find("GET /guest/cards")).toHaveLength(1));
  });

  it("shows a protocol error from the subscription request", async () => {
    installPush({ permission: "granted", existing: true });
    const server = fakeServer({ "POST /guest/push-subscriptions": () => ({ status: 400, body: errorBody("VALIDATION_FAILED") }) });
    renderWithProviders(<PushPanel card={card()} env={env(android)} />, { server });
    await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.click(screen.getByRole("button", { name: "I agree" }));
    expect(await screen.findByText("Please check the entered data.")).toBeTruthy();
  });

  it("offers to turn push back on and to withdraw when consented but not push-ready", async () => {
    const { requestPermission } = installPush({ permission: "granted", existing: true });
    const consented = card({ marketingConsent: true });
    const server = serverWithSubscribe();
    renderWithProviders(<PushPanel card={consented} env={env(android)} />, { server, cards: cardsState([consented]) });
    expect(screen.getByRole("switch", { name: "Receive offers and news from “Кофейня A”" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByRole("checkbox")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Turn on notifications" }));
    await waitFor(() => expect(server.find("POST /guest/push-subscriptions")).toHaveLength(1));
    expect(requestPermission).not.toHaveBeenCalled();
    expect(server.find("POST /guest/push-subscriptions")[0]?.body).toEqual({ subscription: subscriptionJson });
  });

  it("shows notifications as unavailable when the server has not implemented them", async () => {
    installPush({ permission: "granted", existing: true });
    const server = fakeServer({ "POST /guest/push-subscriptions": () => ({ status: 501, body: errorBody("NOT_IMPLEMENTED") }) });
    renderWithProviders(<PushPanel card={card()} env={env(android)} />, { server });
    await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.click(screen.getByRole("button", { name: "I agree" }));
    expect(await screen.findByText("Notifications are not available yet.")).toBeTruthy();
  });
});

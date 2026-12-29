import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PlatformEnv } from "../../shared/platform.ts";
import { card, errorBody, fakeServer, renderApp, renderWithProviders } from "../../test-utils.tsx";
import { listenForInstallPrompt } from "./install-prompt.ts";
import { InstalledAppHint } from "./InstalledAppHint.tsx";
import { scannedPath } from "./ScanRoute.tsx";

const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1";
function env(overrides: Partial<PlatformEnv> = {}): PlatformEnv {
  return { userAgent: iphone, maxTouchPoints: 5, standalone: false, hasServiceWorker: true, hasPushManager: false, hasNotification: false, hasTelegramBridge: false, ...overrides };
}

describe("Install link claim", () => {
  it("claims the token before loading cards and cleans the URL", async () => {
    const server = fakeServer({
      "POST /guest/claim-install": () => ({ body: { cards: [card()] } }),
      "GET /guest/cards": () => ({ body: { cards: [card()] } }),
    });
    const { router } = renderApp({ route: "/?install=tok1", server });
    expect(await screen.findByText("Кофейня A")).toBeTruthy();
    expect(server.find("POST /guest/claim-install")[0]?.body).toEqual({ token: "tok1" });
    const order = server.calls.map((c) => `${c.method} ${c.path}`).filter((k) => k === "POST /guest/claim-install" || k === "GET /guest/cards");
    expect(order[0]).toBe("POST /guest/claim-install");
    expect(router.state.location.search).toBe("");
  });

  it("explains an expired install link", async () => {
    const server = fakeServer({ "POST /guest/claim-install": () => ({ status: 401, body: errorBody("UNAUTHENTICATED") }) });
    renderApp({ route: "/?install=old", server });
    expect(await screen.findByText("The install link has expired. Scan the register code again from the app.")).toBeTruthy();
  });
});

describe("InstalledAppHint", () => {
  it("shows in iOS Safari and stays dismissed", async () => {
    const { unmount } = renderWithProviders(<InstalledAppHint env={env()} />);
    await userEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(screen.queryByText(/Already installed the app/)).toBeNull();
    unmount();
    renderWithProviders(<InstalledAppHint env={env()} />);
    expect(screen.queryByText(/Already installed the app/)).toBeNull();
  });

  it("is hidden in the installed app", () => {
    renderWithProviders(<InstalledAppHint env={env({ standalone: true })} />);
    expect(screen.queryByText(/Already installed the app/)).toBeNull();
  });
});

describe("scannedPath", () => {
  const origin = "https://nextcupfree.com";
  it.each([
    ["https://nextcupfree.com/q/ABCD2345", "/q/ABCD2345"],
    ["https://evil.example/q/ABCD2345", null],
    ["https://nextcupfree.com/cards/bus_1", null],
    ["https://nextcupfree.com/q/AB%2F..", null],
    ["https://nextcupfree.com/bag?code=0abc1def2ghj3kmn", "/bag?code=0abc1def2ghj3kmn"],
    ["https://nextcupfree.com/bag?code=a%26b&next=/settings", "/bag?code=a%26b"],
    ["https://evil.example/bag?code=0abc1def2ghj3kmn", null],
    ["https://nextcupfree.com/bag", null],
    ["https://nextcupfree.com/bag?code=", null],
    ["not a url", null],
  ])("%s → %s", (text, expected) => {
    expect(scannedPath(text, origin)).toBe(expected);
  });
});

describe("Way back from the scanner", () => {
  it.each([
    ["no state", undefined],
    ["a broken state", { businessId: 5 }],
    ["an empty id", { businessId: "" }],
  ])("leads to my cards with %s", async (_name, state) => {
    const { router } = renderApp({ route: "/settings" });
    await act(() => router.navigate("/scan", { state }));
    const back = await screen.findByRole("link", { name: "Back to my cards" });
    expect(back.getAttribute("href")).toBe("/");
    expect(screen.queryByRole("link", { name: "Back to the card" })).toBeNull();
  });

  it("encodes the Business id of the card", async () => {
    const { router } = renderApp({ route: "/settings" });
    await act(() => router.navigate("/scan", { state: { businessId: "../settings" } }));
    const back = await screen.findByRole("link", { name: "Back to the card" });
    expect(back.getAttribute("href")).toBe("/cards/..%2Fsettings");
  });
});

describe("Install app button", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("appears when the browser offers installation and opens its prompt", async () => {
    const target = new EventTarget() as unknown as Window;
    listenForInstallPrompt(target);
    const prompt = vi.fn(async () => undefined);
    renderApp({ route: "/" });
    expect(screen.queryByRole("button", { name: "Install the app" })).toBeNull();
    const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt, userChoice: Promise.resolve({ outcome: "accepted" }) });
    act(() => {
      target.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
    await userEvent.click(await screen.findByRole("button", { name: "Install the app" }));
    expect(prompt).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Install the app" })).toBeNull());
  });
});

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { leaveTo } from "../../shared/leave.ts";
import type { PlatformEnv } from "../../shared/platform.ts";
import { card, docsProgram, errorBody, fakeServer, meta, pointsProgram, renderWithProviders, type Handler } from "../../test-utils.tsx";
import { AddToWallet } from "./AddToWallet.tsx";

vi.mock("../../shared/leave.ts", () => ({ leaveTo: vi.fn() }));

const ua = {
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1",
  android: "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15",
  windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

function env(userAgent: string, overrides: Partial<PlatformEnv> = {}): PlatformEnv {
  return { userAgent, maxTouchPoints: 0, standalone: false, hasServiceWorker: true, hasPushManager: true, hasNotification: true, hasTelegramBridge: false, ...overrides };
}

function walletServer(providers: string[] | undefined, add: Handler = () => ({ body: { provider: "google", url: "https://pay.google.com/gp/v/save/jwt" } })) {
  return fakeServer({
    "GET /meta": () => ({ body: providers ? { ...meta, walletProviders: providers } : meta }),
    "POST /guest/customers/cus_1/wallet-passes": add,
  });
}

const buttonNames = () => screen.queryAllByRole("button").map((b) => b.textContent);

describe("AddToWallet", () => {
  afterEach(() => vi.mocked(leaveTo).mockClear());

  it.each([
    ["iPhone", ua.iphone, ["Add to Apple Wallet"]],
    ["Android", ua.android, ["Add to Google Wallet"]],
    ["Mac", ua.mac, ["Add to Apple Wallet", "Add to Google Wallet"]],
    ["Windows", ua.windows, ["Add to Google Wallet"]],
  ])("shows the buttons for %s", async (_name, userAgent, want) => {
    renderWithProviders(<AddToWallet card={card()} env={env(userAgent)} />, { server: walletServer(["apple", "google"]) });
    await waitFor(() => expect(buttonNames()).toEqual(want));
  });

  it("shows only the providers the server enables", async () => {
    renderWithProviders(<AddToWallet card={card()} env={env(ua.mac)} />, { server: walletServer(["google"]) });
    await waitFor(() => expect(buttonNames()).toEqual(["Add to Google Wallet"]));
  });

  it.each([[undefined], [[]]])("renders nothing while Wallet passes are off (%j)", async (providers) => {
    const { container, server } = renderWithProviders(<AddToWallet card={card()} env={env(ua.iphone)} />, { server: walletServer(providers) });
    await waitFor(() => expect(server.find("GET /meta")).toHaveLength(1));
    expect(container.textContent).toBe("");
  });

  it("renders nothing when no provider fits the phone", async () => {
    const { container, server } = renderWithProviders(<AddToWallet card={card()} env={env(ua.iphone)} />, { server: walletServer(["google"]) });
    await waitFor(() => expect(server.find("GET /meta")).toHaveLength(1));
    expect(container.textContent).toBe("");
  });

  it("asks to open a real browser in an in-app browser", async () => {
    renderWithProviders(<AddToWallet card={card()} env={env(`${ua.android} Telegram-Android/11.5.3`)} />, { server: walletServer(["apple", "google"]) });
    expect(await screen.findByText("To add the card to Wallet, open this page in Safari or Chrome.")).toBeTruthy();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("has one button per active Program", async () => {
    const stamps = { ...docsProgram, id: "prg_1" };
    const points = { ...pointsProgram, id: "prg_2" };
    const paused = { ...pointsProgram, id: "prg_3", active: false };
    renderWithProviders(<AddToWallet card={card({ programs: [stamps, points, paused] })} env={env(ua.android)} />, { server: walletServer(["google"]) });
    await waitFor(() => expect(buttonNames()).toEqual(["Add to Google Wallet: stamps card", "Add to Google Wallet: points card"]));
  });

  it("creates the pass and leaves for the provider's page", async () => {
    const server = walletServer(["apple", "google"], () => ({ body: { provider: "apple", url: "/api/v1/wallet/apple/download/tok", expiresAt: "2026-12-11T10:10:00Z" } }));
    renderWithProviders(<AddToWallet card={card()} env={env(ua.iphone)} />, { server });
    await userEvent.click(await screen.findByRole("button", { name: "Add to Apple Wallet" }));
    await waitFor(() => expect(leaveTo).toHaveBeenCalledWith("/api/v1/wallet/apple/download/tok"));
    const call = server.find("POST /guest/customers/cus_1/wallet-passes")[0];
    expect(call?.body).toEqual({ programId: "prg_1", provider: "apple" });
    expect(call?.headers.get("Idempotency-Key")).toBeTruthy();
  });

  it("reuses the Idempotency-Key when retrying after a network failure", async () => {
    let first = true;
    const server = walletServer(["google"], () => {
      if (first) {
        first = false;
        return { status: 500, body: errorBody("INTERNAL") };
      }
      return { body: { provider: "google", url: "https://pay.google.com/gp/v/save/jwt" } };
    });
    renderWithProviders(<AddToWallet card={card()} env={env(ua.android)} />, { server });
    const button = await screen.findByRole("button", { name: "Add to Google Wallet" });
    await userEvent.click(button);
    await screen.findByRole("alert");
    await userEvent.click(button);
    await waitFor(() => expect(leaveTo).toHaveBeenCalledWith("https://pay.google.com/gp/v/save/jwt"));
    const [a, b] = server.find("POST /guest/customers/cus_1/wallet-passes");
    expect(a?.headers.get("Idempotency-Key")).toBe(b?.headers.get("Idempotency-Key"));
  });

  it("says Wallet is not available when the server refuses the provider", async () => {
    const server = walletServer(["google"], () => ({ status: 404, body: errorBody("NOT_FOUND") }));
    renderWithProviders(<AddToWallet card={card()} env={env(ua.android)} />, { server });
    await userEvent.click(await screen.findByRole("button", { name: "Add to Google Wallet" }));
    expect(await screen.findByText("Wallet cards are not available right now.")).toBeTruthy();
    expect(leaveTo).not.toHaveBeenCalled();
  });

  it("speaks Russian", async () => {
    renderWithProviders(<AddToWallet card={card()} env={env(ua.mac)} />, { server: walletServer(["apple", "google"]), locale: "ru" });
    const section = await screen.findByRole("region", { name: "Карта в Wallet" });
    expect(within(section).getByRole("button", { name: "Добавить в Apple Wallet" })).toBeTruthy();
    expect(within(section).getByRole("button", { name: "Добавить в Google Wallet" })).toBeTruthy();
  });
});

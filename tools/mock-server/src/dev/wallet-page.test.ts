import { afterEach, describe, expect, it } from "vitest";
import { type Running, start } from "../server.ts";
import { loadConfig, parseWalletProviders } from "../platform/config.ts";

describe("MOCK_WALLET_PROVIDERS", () => {
  it("enables Apple and Google by default and none with off", () => {
    expect(loadConfig({ PORT: "0" }).walletProviders).toEqual(["apple", "google"]);
    expect(parseWalletProviders("off")).toEqual([]);
    expect(parseWalletProviders("google, google")).toEqual(["google"]);
    expect(() => parseWalletProviders("samsung")).toThrow(/unknown provider/);
  });
});

describe("/_dev/wallet/google/{jwt}", () => {
  let running: Running | undefined;
  afterEach(async () => {
    await running?.close();
    running = undefined;
  });

  async function saveLink(): Promise<string> {
    running = await start(loadConfig({ PORT: "0" }));
    const base = running.url;
    const json = (r: Response) => r.json() as Promise<Record<string, unknown>>;
    const business = await json(
      await fetch(`${base}/api/v1/_test/businesses`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Кофейня", program: { mechanic: "stamps", counters: { stamps: {} }, rewards: [{ id: "coffee", counter: "stamps", cost: 6 }] } }),
      }),
    );
    const registerCode = ((business["locations"] as { registerCode: string }[])[0] ?? { registerCode: "" }).registerCode;
    const scan = await fetch(`${base}/api/v1/guest/scan`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: base },
      body: JSON.stringify({ registerCode }),
    });
    const cookie = (scan.headers.getSetCookie()[0] ?? "").split(";")[0] ?? "";
    const customerId = ((await json(scan))["customer"] as { id: string }).id;
    const link = await json(
      await fetch(`${base}/api/v1/guest/customers/${customerId}/wallet-passes`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: base, Cookie: cookie },
        body: JSON.stringify({ programId: business["programId"], provider: "google" }),
      }),
    );
    return String(link["url"]);
  }

  it("shows the card without scripts and saves it", async () => {
    const url = await saveLink();
    expect(url).toMatch(/\/_dev\/wallet\/google\/[^/]+$/);
    const res = await fetch(url);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-security-policy")).toContain("default-src 'none'");
    const html = await res.text();
    expect(html).toContain("Имитация Google Wallet");
    expect(html).toContain("Кофейня");
    expect(html).not.toContain("<script");
    const saved = await fetch(url, { method: "POST" });
    expect(saved.status).toBe(200);
    expect(await saved.text()).toContain("Карта сохранена");
  });

  it("answers 404 to a broken link", async () => {
    await saveLink();
    const res = await fetch(`${running?.url}/_dev/wallet/google/a.b.c`);
    expect(res.status).toBe(404);
  });
});

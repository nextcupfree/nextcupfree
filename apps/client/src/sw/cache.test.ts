import { afterEach, describe, expect, it, vi } from "vitest";
import { cacheStrategy, pageResponse, saveShell, shellAssets, shellUrls } from "./cache.ts";

const origin = "https://nextcupfree.com";
const get = (url: string, mode = "cors") => ({ method: "GET", mode, url });

describe("cacheStrategy", () => {
  it.each([
    [get("https://nextcupfree.com/cards/bus_1", "navigate"), "network-first-shell"],
    [get("https://nextcupfree.com/assets/index-abc.js"), "cache-first"],
    [get("https://nextcupfree.com/api/v1/guest/cards"), "network-only"],
    [get("https://nextcupfree.com/api/v1/manifest/tok", "navigate"), "network-only"],
    [get("https://nextcupfree.com/_dev/push", "navigate"), "network-only"],
    [{ method: "POST", mode: "cors", url: "https://nextcupfree.com/assets/x.js" }, "network-only"],
    [get("https://example.com/assets/x.js"), "network-only"],
    [get("https://nextcupfree.com/icons/icon-192.png"), "network-only"],
  ])("%o → %s", (request, expected) => {
    expect(cacheStrategy(request, origin)).toBe(expected);
  });
});

describe("the offline shell", () => {
  it("holds the page and the built code, but not the QR decoder", () => {
    const assets = shellAssets(["index-a.js", "index-b.css", "SettingsPage-c.js", "jsQR-d.js", "photo.png"]);
    expect(assets).toEqual(["/assets/index-a.js", "/assets/index-b.css", "/assets/SettingsPage-c.js"]);
    expect(shellUrls(assets)).toEqual(["/", "/manifest.webmanifest", "/icons/icon-192.png", ...assets]);
  });

  /** Caches by name; `addAll` fails as a whole while `online` is false. */
  function fakeCaches(initial: Record<string, string[]>) {
    const net = { online: true };
    const stores = new Map(Object.entries(initial).map(([name, urls]) => [name, new Set(urls)]));
    const storage = {
      open: async (name: string) => {
        const urls = stores.get(name) ?? new Set<string>();
        stores.set(name, urls);
        return {
          match: async (url: string) => (urls.has(url) ? new Response() : undefined),
          addAll: async (all: string[]) => {
            if (!net.online) throw new TypeError("Failed to fetch");
            for (const url of all) urls.add(url);
          },
        };
      },
      keys: async () => [...stores.keys()],
      delete: async (name: string) => stores.delete(name),
    };
    return { net, stores, storage: storage as unknown as CacheStorage };
  }

  it("replaces the previous version only once the new one is complete", async () => {
    const { net, stores, storage } = fakeCaches({ "ncf-shell-old": ["/"], other: [] });
    net.online = false;
    expect(await saveShell(storage, "ncf-shell-new", ["/", "/assets/a.js"])).toBe(false);
    expect(stores.get("ncf-shell-old")?.has("/")).toBe(true);
    net.online = true;
    expect(await saveShell(storage, "ncf-shell-new", ["/", "/assets/a.js"])).toBe(true);
    expect([...stores.keys()].sort()).toEqual(["ncf-shell-new", "other"]);
    expect(stores.get("ncf-shell-new")?.has("/assets/a.js")).toBe(true);
  });
});

describe("pageResponse", () => {
  afterEach(() => vi.useRealTimers());
  const fresh = new Response("fresh");
  const saved = new Response("saved");
  const never = new Promise<Response>(() => undefined);

  it("prefers the network", async () => {
    expect(await pageResponse(Promise.resolve(fresh), Promise.resolve(saved))).toBe(fresh);
  });

  it("opens the saved page when the network fails", async () => {
    expect(await pageResponse(Promise.reject(new TypeError("offline")), Promise.resolve(saved))).toBe(saved);
  });

  it("opens the saved page when the network hangs", async () => {
    vi.useFakeTimers();
    const response = pageResponse(never, Promise.resolve(saved));
    await vi.advanceTimersByTimeAsync(3_000);
    expect(await response).toBe(saved);
  });

  it("waits for the network without a saved page", async () => {
    await expect(pageResponse(Promise.reject(new TypeError("offline")), Promise.resolve(undefined))).rejects.toThrow("offline");
    expect(await pageResponse(Promise.resolve(fresh), Promise.reject(new Error("no storage")))).toBe(fresh);
  });
});

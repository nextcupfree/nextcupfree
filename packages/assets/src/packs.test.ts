import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { assetPacks, defaultAssetPackId, getAssetPack, resolveAssetPack, textFor, type LocalizedText } from "./index.ts";

const packsDir = join(import.meta.dirname, "..", "packs");
const folders = readdirSync(packsDir).filter((name) => statSync(join(packsDir, name)).isDirectory()).sort();

type Manifest = { id: string; title: Record<string, string>; stamp: { empty: string; filled: string }; reward: string; preview: string };
const manifest = (id: string) => JSON.parse(readFileSync(join(packsDir, id, "pack.json"), "utf8")) as Manifest;

afterEach(() => {
  vi.restoreAllMocks();
});

describe("asset packs", () => {
  it("loads every pack folder, the default first", () => {
    expect(folders).toContain(defaultAssetPackId);
    expect(assetPacks.map((pack) => pack.id)).toEqual([defaultAssetPackId, ...folders.filter((id) => id !== defaultAssetPackId)]);
  });

  describe.each(folders)("%s", (folder) => {
    const pack = manifest(folder);
    const referenced = [pack.stamp.empty, pack.stamp.filled, pack.reward, pack.preview];

    it("has id equal to the folder name", () => {
      expect(pack.id).toBe(folder);
    });

    it.each(["ru", "en", "kk", "uz", "de"] as const)("has a title in %s, also after loading", (locale) => {
      expect(pack.title[locale]?.trim()).toBeTruthy();
      expect(getAssetPack(folder)?.title[locale]).toBe(pack.title[locale]);
    });

    it("references existing files", () => {
      for (const file of referenced) expect(existsSync(join(packsDir, folder, file)), file).toBe(true);
    });

    it("resolves every image to a URL", () => {
      const loaded = getAssetPack(folder);
      expect(loaded).toBeDefined();
      for (const url of [loaded?.stamp.empty, loaded?.stamp.filled, loaded?.reward, loaded?.preview]) {
        expect(typeof url).toBe("string");
        expect(url).not.toBe("");
      }
    });

    it.each(readdirSync(join(packsDir, folder)).filter((file) => file.endsWith(".svg")))("%s is a safe SVG", (file) => {
      const svg = readFileSync(join(packsDir, folder, file), "utf8");
      expect(svg).toMatch(/<svg[^>]*\sviewBox="[^"]+"/);
      expect(svg).not.toMatch(/<script/i);
      expect(svg).not.toMatch(/<foreignObject/i);
      expect(svg).not.toMatch(/\son[a-z]+\s*=/i);
      expect(svg).not.toMatch(/href\s*=\s*["']\s*(https?:|data:|javascript:)/i);
    });
  });
});

describe("resolveAssetPack", () => {
  it("returns the requested pack", () => {
    expect(resolveAssetPack("pizza-slice").id).toBe("pizza-slice");
  });

  it("falls back to the default pack for a missing id", () => {
    expect(resolveAssetPack(undefined).id).toBe(defaultAssetPackId);
    expect(resolveAssetPack("").id).toBe(defaultAssetPackId);
  });

  it("falls back to the default pack for an unknown id and warns", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(resolveAssetPack("nope").id).toBe(defaultAssetPackId);
    expect(warn).toHaveBeenCalledWith("[assets] unknown asset pack", { id: "nope" });
  });
});

describe("textFor", () => {
  // Third-party packs may have only the two required languages.
  const twoLanguages: LocalizedText = { ru: "Чашки", en: "Cups" };

  it("picks the title in the UI language", () => {
    const title: LocalizedText = { ...twoLanguages, kk: "Кеселер", uz: "Piyolalar", de: "Tassen" };
    expect(textFor(title, "ru")).toBe("Чашки");
    expect(textFor(title, "en")).toBe("Cups");
    expect(textFor(title, "kk")).toBe("Кеселер");
    expect(textFor(title, "uz")).toBe("Piyolalar");
    expect(textFor(title, "de")).toBe("Tassen");
  });

  it("falls back to English when the language is missing", () => {
    expect(textFor(twoLanguages, "kk")).toBe("Cups");
    expect(textFor(twoLanguages, "uz")).toBe("Cups");
    expect(textFor(twoLanguages, "de")).toBe("Cups");
  });
});

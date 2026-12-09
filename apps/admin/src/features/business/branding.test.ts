import { resolveAssetPack } from "@nextcupfree/assets";
import { describe, expect, it } from "vitest";
import { docsProgram } from "../../test-utils.tsx";
import { assetImagesOf, brandColorProblem, imageUsage, packWithImages, precheckDimensions, precheckFile, readBrandColor } from "./branding.ts";

describe("precheckFile", () => {
  it.each([
    [{ type: "image/png", size: 0 }, "empty"],
    [{ type: "image/png", size: 262_145 }, "tooLarge"],
    [{ type: "image/gif", size: 10 }, "type"],
    [{ type: "image/svg+xml", size: 10 }, "type"],
    [{ type: "", size: 10 }, "type"],
    [{ type: "image/png", size: 262_144 }, undefined],
    [{ type: "image/jpeg", size: 10 }, undefined],
    [{ type: "image/webp", size: 10 }, undefined],
  ] as const)("%o → %s", (file, problem) => {
    expect(precheckFile(file)).toBe(problem);
  });

  it("checks the sides", () => {
    expect(precheckDimensions({ width: 1025, height: 1 })).toBe("dimensions");
    expect(precheckDimensions({ width: 1, height: 1025 })).toBe("dimensions");
    expect(precheckDimensions({ width: 1024, height: 1024 })).toBeUndefined();
  });
});

describe("brand color", () => {
  it.each([
    ["", undefined],
    ["#1D4ED8", undefined],
    ["#6b3e26", undefined],
    ["red", "hex"],
    ["#12345", "hex"],
    ["#FFFF00", "contrast"],
    ["#FFFFFF", "contrast"],
  ] as const)("%s → %s", (value, problem) => {
    expect(brandColorProblem(value)).toBe(problem);
  });

  it("reads a string from the public attrs only", () => {
    expect(readBrandColor({ public: { brandColor: "#1D4ED8" } })).toBe("#1D4ED8");
    expect(readBrandColor({ public: { brandColor: 5 } })).toBe("");
    expect(readBrandColor(undefined)).toBe("");
  });
});

describe("custom images of a program", () => {
  it("reads only string slots", () => {
    expect(assetImagesOf({ public: { assetImages: { stampEmpty: "img_e", stampFilled: 3, reward: "" } } })).toEqual({ stampEmpty: "img_e" });
    expect(assetImagesOf({ public: { assetImages: "img" } })).toEqual({});
    expect(assetImagesOf(undefined)).toEqual({});
  });

  it("puts them over the built-in pack", () => {
    const pack = resolveAssetPack("coffee-classic");
    const url = (id: string) => `/api/v1/images/${id}`;
    expect(packWithImages("coffee-classic", { stampFilled: "img_f", reward: "img_r" }, url)).toEqual({
      ...pack,
      stamp: { empty: pack.stamp.empty, filled: "/api/v1/images/img_f" },
      reward: "/api/v1/images/img_r",
    });
  });
});

describe("imageUsage", () => {
  it("names the logo and the programs that use each image", () => {
    const programs = [
      docsProgram({ attrs: { public: { title: "Кофе", assetImages: { stampFilled: "img_a", reward: "img_b" } } } }),
      docsProgram({ id: "prg_2", attrs: { public: { title: "Чай", assetImages: { stampEmpty: "img_a" } } } }),
    ];
    expect(imageUsage("img_b", programs)).toEqual({ img_b: { logo: true, programs: ["Кофе"] }, img_a: { logo: false, programs: ["Кофе", "Чай"] } });
    expect(imageUsage(undefined, [])).toEqual({});
  });
});

import { resolveAssetPack } from "@nextcupfree/assets";
import { describe, expect, it } from "vitest";
import type { Program, PublicBusiness } from "../../shared/types.ts";
import { docsProgram } from "../../test-utils.tsx";
import { brandingOf, customImageSlot } from "./brand.ts";

const imageUrl = (id: string) => `/api/v1/images/${id}`;
const builtIn = resolveAssetPack(docsProgram.assetPack);

function biz(branding: boolean, extra: Partial<PublicBusiness> = {}, pub: Record<string, unknown> = {}): PublicBusiness {
  return { id: "bus_1", name: "Кофейня A", branding, ...extra, attrs: { public: pub } };
}

function program(assetImages: unknown): Program {
  return { ...docsProgram, attrs: { public: { assetImages } } };
}

const everything = { logoImageId: "img_logo" };
const color = { brandColor: "#1D4ED8" };
const images = program({ stampEmpty: "img_e", stampFilled: "img_f", reward: "img_r" });

describe("brandingOf", () => {
  it.each([
    ["no branding, nothing set", biz(false), docsProgram, undefined, undefined, builtIn],
    ["no branding, everything set", biz(false, everything, color), images, undefined, undefined, builtIn],
    ["branding, nothing set", biz(true), docsProgram, undefined, undefined, builtIn],
    ["branding, color only", biz(true, {}, color), docsProgram, "#1D4ED8", undefined, builtIn],
    ["branding, logo only", biz(true, everything), docsProgram, undefined, "/api/v1/images/img_logo", builtIn],
    [
      "branding, everything set",
      biz(true, everything, color),
      images,
      "#1D4ED8",
      "/api/v1/images/img_logo",
      { ...builtIn, stamp: { empty: "/api/v1/images/img_e", filled: "/api/v1/images/img_f" }, reward: "/api/v1/images/img_r" },
    ],
    [
      "branding, one custom slot",
      biz(true),
      program({ stampFilled: "img_f" }),
      undefined,
      undefined,
      { ...builtIn, stamp: { ...builtIn.stamp, filled: "/api/v1/images/img_f" } },
    ],
    ["branding, malformed assetImages", biz(true), program("img_f"), undefined, undefined, builtIn],
    ["branding, non-string slots", biz(true), program({ stampEmpty: 5, reward: "" }), undefined, undefined, builtIn],
  ] as const)("%s", (_, business, prog, accent, logo, pack) => {
    const b = brandingOf(business, imageUrl);
    expect(b.accentColor).toBe(accent);
    expect(b.logoSrc).toBe(logo);
    expect(b.packFor(prog)).toEqual(pack);
  });

  it("falls back to the built-in image for a slot that failed to load", () => {
    const b = brandingOf(biz(true), imageUrl);
    expect(b.packFor(images, new Set(["stampFilled", "reward"]))).toEqual({ ...builtIn, stamp: { ...builtIn.stamp, empty: "/api/v1/images/img_e" } });
  });

  it("names the slot of a custom image source", () => {
    const b = brandingOf(biz(true), imageUrl);
    expect(customImageSlot(b.packFor(images), "http://localhost/api/v1/images/img_r")).toBe("reward");
    expect(customImageSlot(b.packFor(images), "/api/v1/images/img_e")).toBe("stampEmpty");
    expect(customImageSlot(b.packFor(images), builtIn.reward)).toBeUndefined();
  });

  it("ignores a logo the server sent without branding", () => {
    expect(brandingOf(biz(false, everything), imageUrl).logoSrc).toBeUndefined();
  });
});

// Business branding for the guest card (docs/protocol.md, «Брендинг»): applied only
// when the plan has the feature (`business.branding`); otherwise the built-in look.
import { resolveAssetPack, type AssetPack } from "@nextcupfree/assets";
import type { Program, PublicBusiness } from "../../shared/types.ts";

/** Keys of `program.attrs.public.assetImages`. */
export type ImageSlot = "stampEmpty" | "stampFilled" | "reward";

export type Branding = {
  /** `attrs.public.brandColor` when it is a string; `ThemeScope` checks validity and contrast. */
  accentColor?: string;
  /** The logo image. */
  logoSrc?: string;
  /** The program's built-in pack with its custom images over it, except slots that failed to load. */
  packFor(program: Program, failed?: ReadonlySet<ImageSlot>): AssetPack;
};

function publicAttr(attrs: { public?: Record<string, unknown> } | undefined, name: string): unknown {
  return attrs?.public?.[name];
}

function customImages(program: Program): Partial<Record<ImageSlot, string>> {
  const value = publicAttr(program.attrs, "assetImages");
  if (typeof value !== "object" || value === null) return {};
  const out: Partial<Record<ImageSlot, string>> = {};
  for (const slot of ["stampEmpty", "stampFilled", "reward"] as const) {
    const id = (value as Record<string, unknown>)[slot];
    if (typeof id === "string" && id !== "") out[slot] = id;
  }
  return out;
}

/** What of the business's branding the guest sees; `imageUrl` maps an image id to its address. */
export function brandingOf(business: PublicBusiness, imageUrl: (id: string) => string): Branding {
  if (!business.branding) return { packFor: (program) => resolveAssetPack(program.assetPack) };
  const color = publicAttr(business.attrs, "brandColor");
  return {
    ...(typeof color === "string" ? { accentColor: color } : {}),
    ...(business.logoImageId ? { logoSrc: imageUrl(business.logoImageId) } : {}),
    packFor(program, failed = new Set()) {
      const pack = resolveAssetPack(program.assetPack);
      const custom = customImages(program);
      const pick = (slot: ImageSlot, builtIn: string) => {
        const id = custom[slot];
        return id !== undefined && !failed.has(slot) ? imageUrl(id) : builtIn;
      };
      return {
        ...pack,
        stamp: { empty: pick("stampEmpty", pack.stamp.empty), filled: pick("stampFilled", pack.stamp.filled) },
        reward: pick("reward", pack.reward),
      };
    },
  };
}

/** The slot of `pack` whose image is `src` (absolute or path), when it is not the built-in one. */
export function customImageSlot(pack: AssetPack, src: string): ImageSlot | undefined {
  const path = src.startsWith("/") ? src : new URL(src, "http://x").pathname;
  const builtIn = resolveAssetPack(pack.id);
  const slots: [ImageSlot, string, string][] = [
    ["stampEmpty", pack.stamp.empty, builtIn.stamp.empty],
    ["stampFilled", pack.stamp.filled, builtIn.stamp.filled],
    ["reward", pack.reward, builtIn.reward],
  ];
  return slots.find(([, current, original]) => current === path && current !== original)?.[0];
}

// Images of the business (docs/protocol.md, «Картинки и брендинг»): the checks the server makes,
// repeated before uploading for an instant message, and custom stamp images of a program.
import { resolveAssetPack, type AssetPack } from "@nextcupfree/assets";
import type { Business } from "./types.ts";

export const imageTypes = ["image/png", "image/jpeg", "image/webp"] as const;
export const maxImageBytes = 262_144;
export const maxImageSide = 1024;

/** `details.reason` of a refused upload. */
export type ImageProblem = "empty" | "tooLarge" | "type" | "dimensions";

export function precheckFile(file: { type: string; size: number }): ImageProblem | undefined {
  if (file.size === 0) return "empty";
  if (file.size > maxImageBytes) return "tooLarge";
  if (!(imageTypes as readonly string[]).includes(file.type)) return "type";
  return undefined;
}

export function precheckDimensions(size: { width: number; height: number }): ImageProblem | undefined {
  return size.width > maxImageSide || size.height > maxImageSide ? "dimensions" : undefined;
}

/** Width and height of an image file, when the browser can decode it (undefined: let the server decide). */
export async function readDimensions(file: Blob): Promise<{ width: number; height: number } | undefined> {
  if (typeof createImageBitmap !== "function") return undefined;
  try {
    const bitmap = await createImageBitmap(file);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return undefined;
  }
}

/** Keys of `program.attrs.public.assetImages`. */
export const imageSlots = ["stampEmpty", "stampFilled", "reward"] as const;
export type ImageSlot = (typeof imageSlots)[number];
export type AssetImages = Partial<Record<ImageSlot, string>>;

/** The string slots of `attrs.public.assetImages`. */
export function assetImagesOf(attrs: Business["attrs"]): AssetImages {
  const value = attrs?.public?.["assetImages"];
  if (typeof value !== "object" || value === null) return {};
  const out: AssetImages = {};
  for (const slot of imageSlots) {
    const id = (value as Record<string, unknown>)[slot];
    if (typeof id === "string" && id !== "") out[slot] = id;
  }
  return out;
}

/** The built-in pack with the custom images over it, as the guest app shows it. */
export function packWithImages(packId: string | undefined, images: AssetImages, imageUrl: (id: string) => string): AssetPack {
  const pack = resolveAssetPack(packId);
  const pick = (slot: ImageSlot, builtIn: string) => (images[slot] ? imageUrl(images[slot]) : builtIn);
  return {
    ...pack,
    stamp: { empty: pick("stampEmpty", pack.stamp.empty), filled: pick("stampFilled", pack.stamp.filled) },
    reward: pick("reward", pack.reward),
  };
}

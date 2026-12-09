// Branding settings (docs/protocol.md, «Брендинг»): brand color in the business `public` attrs,
// where the uploaded images are used. The guest app applies them only with the plan feature `branding`.
import { accentPalette, parseHexColor } from "@nextcupfree/ui";
import { assetImagesOf } from "../../shared/images.ts";
import { programLabel } from "../../shared/programs.ts";
import type { Business, ProgramEntity } from "../../shared/types.ts";

export { assetImagesOf, packWithImages, precheckDimensions, precheckFile } from "../../shared/images.ts";

/** `attrs.public.brandColor` as a form value ("" when absent or not a string). */
export function readBrandColor(attrs: Business["attrs"]): string {
  const value = attrs?.public?.["brandColor"];
  return typeof value === "string" ? value : "";
}

/** "" is fine (no color); otherwise `#RRGGBB` with 3:1 contrast against white, as the guest app requires. */
export function brandColorProblem(value: string): "hex" | "contrast" | undefined {
  const v = value.trim();
  if (v === "") return undefined;
  if (!/^#[0-9a-f]{6}$/i.test(v) || !parseHexColor(v)) return "hex";
  return accentPalette(v) ? undefined : "contrast";
}

export type ImageUse = { logo: boolean; programs: string[] };

/** For every image in use: whether it is the logo and which programs show it. */
export function imageUsage(logoImageId: string | undefined, programs: ProgramEntity[]): Record<string, ImageUse> {
  const out: Record<string, ImageUse> = {};
  const use = (id: string) => (out[id] ??= { logo: false, programs: [] });
  if (logoImageId) use(logoImageId).logo = true;
  for (const program of programs) {
    const label = programLabel(program);
    for (const id of new Set(Object.values(assetImagesOf(program.attrs)))) use(id).programs.push(label);
  }
  return out;
}

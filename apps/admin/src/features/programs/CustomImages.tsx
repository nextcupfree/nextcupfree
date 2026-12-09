import { resolveAssetPack } from "@nextcupfree/assets";
import { Button, Notice, useT } from "@nextcupfree/ui";
import type { ChangeEvent } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { imageMessages } from "../../shared/image-messages.ts";
import { imageSlots, imageTypes, type AssetImages, type ImageSlot } from "../../shared/images.ts";
import { ImageUploadError } from "../../shared/ImageUploadError.tsx";
import { useImageUpload } from "../../shared/useImageUpload.ts";
import { programsMessages } from "./messages.ts";
import { PlanLink } from "../../shared/PlanLock.tsx";

const slotKey = { stampEmpty: "images.stampEmpty", stampFilled: "images.stampFilled", reward: "images.reward" } as const;

export type CustomImagesProps = {
  value: AssetImages;
  onChange: (next: AssetImages) => void;
  /** The built-in pack shown where no custom image is set. */
  assetPack: string | undefined;
  /** The plan has no `branding`: no uploads (removing stays possible). */
  locked: boolean;
};

/** «Свои картинки»: an uploaded image per slot over the program's built-in pack (`attrs.public.assetImages`). */
export function CustomImages({ value, onChange, assetPack, locked }: CustomImagesProps) {
  const t = useT(programsMessages);
  const ti = useT(imageMessages);
  const sdk = useSdk();
  const uploads = useImageUpload();
  const pack = resolveAssetPack(assetPack);
  const builtIn: Record<ImageSlot, string> = { stampEmpty: pack.stamp.empty, stampFilled: pack.stamp.filled, reward: pack.reward };
  const isLocked = locked || uploads.locked;

  const set = (slot: ImageSlot, id: string | undefined) => {
    const next = { ...value };
    if (id) next[slot] = id;
    else delete next[slot];
    onChange(next);
  };

  const upload = async (slot: ImageSlot, event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const image = await uploads.upload(file);
    if (image) set(slot, image.id);
  };

  return (
    <fieldset className="ncf-custom-images">
      <legend className="ncf-custom-images__legend">{t("images.title")}</legend>
      <p className="ncf-muted">{t("images.hint")}</p>
      {isLocked ? (
        <Notice tone="info">
          {ti("image.locked")} <PlanLink />
        </Notice>
      ) : null}
      <ul className="ncf-custom-images__slots">
        {imageSlots.map((slot) => {
          const label = t(slotKey[slot]);
          const custom = value[slot];
          return (
            <li key={slot} className="ncf-custom-images__slot">
              <img className="ncf-custom-images__preview" src={custom ? sdk.images.url(custom) : builtIn[slot]} alt={label} />
              <span>{label}</span>
              <label className={`ncf-button ncf-button--secondary ncf-file${isLocked || uploads.busy ? " ncf-file--disabled" : ""}`}>
                {t("images.upload")}
                <input type="file" accept={imageTypes.join(",")} aria-label={t("images.uploadSlot", { slot: label })} disabled={isLocked || uploads.busy} onChange={(event) => void upload(slot, event)} />
              </label>
              {custom ? (
                <Button variant="ghost" aria-label={t("images.removeSlot", { slot: label })} onClick={() => set(slot, undefined)}>
                  {t("images.remove")}
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
      <ImageUploadError error={uploads.error} onRetry={() => void uploads.retry()} />
    </fieldset>
  );
}

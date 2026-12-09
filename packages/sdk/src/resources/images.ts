import { type Context, enc } from "./context.ts";
import type { Image } from "./types.ts";

export type UploadOptions = {
  /** Repeat an upload whose outcome is unknown with the same key (e.g. "Retry"). */
  idempotencyKey?: string;
};

/** Images of the business (Owner uploads; everyone may load them by URL). */
export function images(ctx: Context) {
  const { t } = ctx;
  return {
    /** Upload a PNG, JPEG or WebP file as is; `file.type` is sent as `Content-Type`. */
    upload: (file: Blob, o: UploadOptions = {}): Promise<Image> =>
      t.request("POST", "/images", o.idempotencyKey === undefined ? { rawBody: file } : { rawBody: file, idempotencyKey: o.idempotencyKey }),
    /** URL of an image for `<img src>` (same site as the API). */
    url: (imageId: string): string => t.url(`/images/${enc(imageId)}`),
  };
}

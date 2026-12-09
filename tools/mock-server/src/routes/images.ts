import { type Handlers, ok } from "../platform/http.ts";
import { staffOf } from "../services/access.ts";
import { imageBytes, uploadImage } from "../services/images.ts";

export const imageHandlers: Handlers = {
  uploadImage: (ctx) => ok(uploadImage(ctx.app, staffOf(ctx), ctx.raw ?? { contentType: undefined, bytes: new Uint8Array(0) })),
  getImage: (ctx) => {
    const rec = imageBytes(ctx.app, ctx.params["imageId"] ?? "");
    return {
      status: 200,
      bytes: rec.bytes,
      contentType: rec.contentType,
      headers: {
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cross-Origin-Resource-Policy": "same-origin",
      },
    };
  },
};

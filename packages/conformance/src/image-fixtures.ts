// Small real images for the image tests (docs/protocol.md, «Картинки»).
import { crc32, deflateSync } from "node:zlib";

type Bytes = Uint8Array<ArrayBuffer>;

function chunk(type: string, data: Bytes): Bytes {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(new TextEncoder().encode(type), 4);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

function concat(parts: Bytes[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

export const pngSignature = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** A valid RGB PNG of one color. */
export function png(width: number, height: number, rgb: [number, number, number] = [0x6b, 0x3e, 0x26]): Bytes {
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  ihdr.set([8, 2, 0, 0, 0], 8); // 8-bit RGB, deflate, no filter method, no interlace
  const row = new Uint8Array(1 + width * 3);
  for (let x = 0; x < width; x++) row.set(rgb, 1 + x * 3);
  const raw = new Uint8Array(row.length * height);
  for (let y = 0; y < height; y++) raw.set(row, y * row.length);
  const idat = new Uint8Array(deflateSync(raw));
  return concat([pngSignature, chunk("IHDR", ihdr), chunk("IDAT", idat), chunk("IEND", new Uint8Array(0))]);
}

const fromBase64 = (b64: string): Bytes => new Uint8Array(Buffer.from(b64, "base64"));

/** 3×2 baseline JPEG. */
export const jpeg = fromBase64(
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/2wBDAQMDAwQDBAgEBAgQCwkLEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBD/wAARCAACAAMDAREAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAACP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAVAQEBAAAAAAAAAAAAAAAAAAAGB//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/ADYFKA//2Q==",
);
/** 3×2 lossless WebP (`VP8L`). */
export const webpLossless = fromBase64("UklGRh4AAABXRUJQVlA4TBEAAAAvAkAAAAdQn67VpP+BiOh/AAA=");
/** 3×2 lossy WebP (`VP8 `). */
export const webpLossy = fromBase64("UklGRjQAAABXRUJQVlA4ICgAAACQAQCdASoDAAIAAUAmJYgCdLoAA5gA/vSIh8VvqBnIP1difCfLAAAA");
/** 3×2 lossy WebP with alpha (`VP8X`). */
export const webpAlpha = fromBase64(
  "UklGRlYAAABXRUJQVlA4WAoAAAAQAAAAAgAAAQAAQUxQSAcAAAAAgICAgICAAFZQOCAoAAAAkAEAnQEqAwACAAFAJiWIAnS6AAOYAP70iIfFb6gZyD9XYnwnywAAAA==",
);
/** 3×2 GIF: not an accepted format. */
export const gif = fromBase64("R0lGODlhAwACAPAAAGs+JgAAACH5BAAAAAAALAAAAAADAAIAAAIChF8AOw==");
/** SVG text: never accepted. */
export const svg: Bytes = new Uint8Array(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="3" height="2"><script>alert(1)</script></svg>'));

/** One byte over the 256 KB limit, starting like a PNG. */
export function oversized(): Bytes {
  const out = new Uint8Array(262145);
  out.set(png(1, 1));
  return out;
}

export function blob(bytes: Bytes, type: string): Blob {
  return new Blob([bytes], { type });
}

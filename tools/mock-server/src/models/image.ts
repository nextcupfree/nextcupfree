// Image content checks (docs/protocol.md, «Картинки»): format by the bytes, size, dimensions.

export type ImageType = "image/png" | "image/jpeg" | "image/webp";
export type ImageInfo = { type: ImageType; width: number; height: number };
export type ImageProblem = "empty" | "tooLarge" | "type" | "dimensions";

/** 256 KB: the largest accepted body. */
export const maxImageBytes = 262144;
/** Largest accepted width and height. */
export const maxImageSide = 1024;

const ascii = (bytes: Uint8Array, at: number, length: number) => String.fromCharCode(...bytes.subarray(at, at + length));
const u16be = (b: Uint8Array, at: number) => ((b[at] ?? 0) << 8) | (b[at + 1] ?? 0);
const u16le = (b: Uint8Array, at: number) => (b[at] ?? 0) | ((b[at + 1] ?? 0) << 8);
const u24le = (b: Uint8Array, at: number) => u16le(b, at) | ((b[at + 2] ?? 0) << 16);
const u32be = (b: Uint8Array, at: number) => ((b[at] ?? 0) * 0x1000000 + (u16be(b, at + 1) << 8)) + (b[at + 3] ?? 0);

function png(b: Uint8Array): ImageInfo | undefined {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (b.length < 24 || signature.some((v, i) => b[i] !== v)) return undefined;
  if (ascii(b, 12, 4) !== "IHDR") return undefined;
  return { type: "image/png", width: u32be(b, 16), height: u32be(b, 20) };
}

// SOFn markers carry the frame size; C4 (DHT), C8 (JPG) and CC (DAC) do not.
const sofMarkers = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

function jpeg(b: Uint8Array): ImageInfo | undefined {
  if (b[0] !== 0xff || b[1] !== 0xd8) return undefined;
  let at = 2;
  while (at + 4 <= b.length) {
    if (b[at] !== 0xff) return undefined;
    const marker = b[at + 1] ?? 0;
    if (marker === 0xff) {
      at++; // fill byte
      continue;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      at += 2; // markers without a length
      continue;
    }
    const length = u16be(b, at + 2);
    if (length < 2) return undefined;
    if (sofMarkers.has(marker)) {
      if (at + 9 > b.length) return undefined;
      return { type: "image/jpeg", width: u16be(b, at + 7), height: u16be(b, at + 5) };
    }
    if (marker === 0xda || marker === 0xd9) return undefined; // image data before any frame header
    at += 2 + length;
  }
  return undefined;
}

function webp(b: Uint8Array): ImageInfo | undefined {
  if (b.length < 30 || ascii(b, 0, 4) !== "RIFF" || ascii(b, 8, 4) !== "WEBP") return undefined;
  const chunk = ascii(b, 12, 4);
  if (chunk === "VP8 ") {
    // frame tag (3 bytes) then the start code 9d 01 2a
    if (b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) return undefined;
    return { type: "image/webp", width: u16le(b, 26) & 0x3fff, height: u16le(b, 28) & 0x3fff };
  }
  if (chunk === "VP8L") {
    if (b[20] !== 0x2f) return undefined;
    const bits = (b[21] ?? 0) | ((b[22] ?? 0) << 8) | ((b[23] ?? 0) << 16) | ((b[24] ?? 0) << 24);
    return { type: "image/webp", width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (chunk === "VP8X") return { type: "image/webp", width: u24le(b, 24) + 1, height: u24le(b, 27) + 1 };
  return undefined;
}

/** Format and size from the leading bytes; undefined when not PNG, JPEG or WebP. */
export function sniffImage(bytes: Uint8Array): ImageInfo | undefined {
  return png(bytes) ?? jpeg(bytes) ?? webp(bytes);
}

/** The declared `Content-Type` without parameters, lower case. */
export function mediaType(contentType: string | undefined): string {
  return (contentType ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
}

/** The first problem of an upload in protocol order, or the image info. */
export function checkImage(contentType: string | undefined, bytes: Uint8Array): ImageInfo | { reason: ImageProblem } {
  if (bytes.length === 0) return { reason: "empty" };
  if (bytes.length > maxImageBytes) return { reason: "tooLarge" };
  const info = sniffImage(bytes);
  if (!info || info.type !== mediaType(contentType)) return { reason: "type" };
  if (info.width < 1 || info.height < 1 || info.width > maxImageSide || info.height > maxImageSide) return { reason: "dimensions" };
  return info;
}

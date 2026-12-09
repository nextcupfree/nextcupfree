import { crc32, deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { checkImage, maxImageBytes, sniffImage } from "./image.ts";

function png(width: number, height: number): Uint8Array {
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length);
    const view = new DataView(out.buffer);
    view.setUint32(0, data.length);
    out.set(new TextEncoder().encode(type), 4);
    out.set(data, 8);
    view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
    return out;
  };
  const ihdr = new Uint8Array(13);
  new DataView(ihdr.buffer).setUint32(0, width);
  new DataView(ihdr.buffer).setUint32(4, height);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const raw = new Uint8Array((1 + width * 3) * height);
  const parts = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", new Uint8Array(0))];
  return new Uint8Array(Buffer.concat(parts));
}
const b64 = (s: string) => new Uint8Array(Buffer.from(s, "base64"));
const jpeg = b64(
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/2wBDAQMDAwQDBAgEBAgQCwkLEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBD/wAARCAACAAMDAREAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAACP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAVAQEBAAAAAAAAAAAAAAAAAAAGB//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/ADYFKA//2Q==",
);
const webpLossless = b64("UklGRh4AAABXRUJQVlA4TBEAAAAvAkAAAAdQn67VpP+BiOh/AAA=");
const webpLossy = b64("UklGRjQAAABXRUJQVlA4ICgAAACQAQCdASoDAAIAAUAmJYgCdLoAA5gA/vSIh8VvqBnIP1difCfLAAAA");
const webpAlpha = b64("UklGRlYAAABXRUJQVlA4WAoAAAAQAAAAAgAAAQAAQUxQSAcAAAAAgICAgICAAFZQOCAoAAAAkAEAnQEqAwACAAFAJiWIAnS6AAOYAP70iIfFb6gZyD9XYnwnywAAAA==");
const gif = b64("R0lGODlhAwACAPAAAGs+JgAAACH5BAAAAAAALAAAAAADAAIAAAIChF8AOw==");

describe("sniffImage", () => {
  it.each([
    ["PNG", png(7, 5), { type: "image/png", width: 7, height: 5 }],
    ["JPEG", jpeg, { type: "image/jpeg", width: 3, height: 2 }],
    ["lossless WebP", webpLossless, { type: "image/webp", width: 3, height: 2 }],
    ["lossy WebP", webpLossy, { type: "image/webp", width: 3, height: 2 }],
    ["extended WebP", webpAlpha, { type: "image/webp", width: 3, height: 2 }],
  ])("reads the format and size of a %s", (_name, bytes, expected) => {
    expect(sniffImage(bytes)).toEqual(expected);
  });

  it.each([
    ["a GIF", gif],
    ["SVG text", new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>")],
    ["a truncated PNG", png(2, 2).subarray(0, 20)],
    ["a truncated JPEG", jpeg.subarray(0, 40)],
    ["a truncated WebP", webpLossy.subarray(0, 24)],
    ["nothing", new Uint8Array(0)],
  ])("does not recognize %s", (_name, bytes) => {
    expect(sniffImage(bytes)).toBeUndefined();
  });
});

describe("checkImage", () => {
  it("accepts a known format that matches the declared type", () => {
    expect(checkImage("image/png", png(1024, 1024))).toEqual({ type: "image/png", width: 1024, height: 1024 });
    expect(checkImage("image/jpeg; charset=binary", jpeg)).toEqual({ type: "image/jpeg", width: 3, height: 2 });
  });

  it("names the first problem: empty, tooLarge, type, dimensions", () => {
    expect(checkImage("image/png", new Uint8Array(0))).toEqual({ reason: "empty" });
    const big = new Uint8Array(maxImageBytes + 1);
    big.set(png(1, 1));
    expect(checkImage("image/png", big)).toEqual({ reason: "tooLarge" });
    expect(checkImage("image/png", gif)).toEqual({ reason: "type" });
    expect(checkImage("image/gif", gif)).toEqual({ reason: "type" });
    expect(checkImage("image/png", jpeg)).toEqual({ reason: "type" });
    expect(checkImage(undefined, jpeg)).toEqual({ reason: "type" });
    expect(checkImage("image/png", png(1025, 1))).toEqual({ reason: "dimensions" });
    expect(checkImage("image/png", png(1, 1025))).toEqual({ reason: "dimensions" });
  });

  it("allows exactly 256 KB", () => {
    expect(maxImageBytes).toBe(262144);
  });
});

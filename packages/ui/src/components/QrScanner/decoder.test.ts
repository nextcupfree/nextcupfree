import { encode } from "uqr";
import { afterEach, describe, expect, it, vi } from "vitest";
import jsQR from "jsqr";
import { createDecoder } from "./decoder.ts";

vi.mock("jsqr", async (importOriginal) => {
  const actual = await importOriginal<typeof import("jsqr")>();
  return { default: vi.fn(actual.default) };
});

const scale = 4;
const quiet = 4;

/** RGBA pixels of a QR code with `text` (black modules on white), as a camera frame would hold them. */
function qrFrame(text: string): { width: number; height: number; data: Uint8ClampedArray } {
  const { data: modules, size } = encode(text, { border: 0 });
  const side = (size + quiet * 2) * scale;
  const data = new Uint8ClampedArray(side * side * 4).fill(255);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!modules[y]?.[x]) continue;
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const px = (x + quiet) * scale + dx;
          const py = (y + quiet) * scale + dy;
          data.fill(0, (py * side + px) * 4, (py * side + px) * 4 + 3);
        }
      }
    }
  }
  return { width: side, height: side, data };
}

/** happy-dom has no 2D canvas: the frame comes from a stub context. */
function stubCanvas(frame: ReturnType<typeof qrFrame>) {
  const context = { drawImage: vi.fn(), getImageData: vi.fn(() => ({ data: frame.data, width: frame.width, height: frame.height })) };
  const createElement = document.createElement.bind(document);
  vi.spyOn(document, "createElement").mockImplementation(((tag: string) =>
    tag === "canvas" ? ({ width: 0, height: 0, getContext: () => context } as unknown as HTMLCanvasElement) : createElement(tag)) as typeof document.createElement);
  return context;
}

const video = (width: number, height: number) => ({ videoWidth: width, videoHeight: height }) as HTMLVideoElement;

afterEach(() => {
  vi.restoreAllMocks();
  vi.mocked(jsQR).mockClear();
});

describe("createDecoder", () => {
  it("decodes frames with jsQR when the browser has no BarcodeDetector", async () => {
    const frame = qrFrame("ABCD2345EFGH");
    const context = stubCanvas(frame);
    const decode = createDecoder({} as typeof globalThis);
    expect(await decode(video(frame.width, frame.height))).toBe("ABCD2345EFGH");
    expect(await decode(video(frame.width, frame.height))).toBe("ABCD2345EFGH");
    expect(context.drawImage).toHaveBeenCalledTimes(2);
    expect(jsQR).toHaveBeenCalledTimes(2);
  });

  it("returns null for an empty video frame without decoding", async () => {
    const decode = createDecoder({} as typeof globalThis);
    expect(await decode(video(0, 0))).toBeNull();
    expect(jsQR).not.toHaveBeenCalled();
  });

  it("uses the native BarcodeDetector and never jsQR when it exists", async () => {
    const detect = vi.fn(async () => [{ rawValue: "NATIVE123456" }]);
    const BarcodeDetector = vi.fn(function (this: unknown) {
      return { detect };
    });
    const decode = createDecoder({ BarcodeDetector } as unknown as typeof globalThis);
    expect(await decode(video(10, 10))).toBe("NATIVE123456");
    expect(BarcodeDetector).toHaveBeenCalledWith({ formats: ["qr_code"] });
    expect(jsQR).not.toHaveBeenCalled();
  });

  it("tries to download jsQR again after a failure", async () => {
    let online = false;
    vi.resetModules();
    vi.doMock("jsqr", () => {
      if (!online) throw new TypeError("Failed to fetch dynamically imported module");
      return { default: () => ({ data: "ABCD2345EFGH" }) };
    });
    const { createDecoder: create } = await import("./decoder.ts");
    stubCanvas(qrFrame("ABCD2345EFGH"));
    const decode = create({} as typeof globalThis);
    await expect(decode(video(10, 10))).rejects.toThrow();
    online = true;
    expect(await decode(video(10, 10))).toBe("ABCD2345EFGH");
  });
});

// QR decoding from a <video> frame: native BarcodeDetector where available, jsQR otherwise.
// jsQR is loaded on demand: browsers with BarcodeDetector never download it, and apps keep it out of their main bundle.

/** Subset of the Barcode Detection API (not in every TypeScript DOM lib, missing in iOS Safari). */
type BarcodeDetectorLike = { detect(source: CanvasImageSource): Promise<{ rawValue: string }[]> };
type BarcodeDetectorConstructor = new (options: { formats: string[] }) => BarcodeDetectorLike;

export type FrameDecoder = (video: HTMLVideoElement) => Promise<string | null>;

let fallbackWarned = false;
let jsQrModule: Promise<typeof import("jsqr").default> | undefined;

function loadJsQr(): Promise<typeof import("jsqr").default> {
  jsQrModule ??= import("jsqr").then(
    (m) => m.default,
    (error: unknown) => {
      // No connection: the next frame tries again instead of a scanner that is dead until a reload.
      jsQrModule = undefined;
      throw error;
    },
  );
  return jsQrModule;
}

/** Picks the decoder for this browser. */
export function createDecoder(scope: typeof globalThis = globalThis): FrameDecoder {
  const Native = (scope as { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector;
  if (Native) {
    const detector = new Native({ formats: ["qr_code"] });
    return async (video) => {
      const codes = await detector.detect(video);
      return codes[0]?.rawValue ?? null;
    };
  }

  if (import.meta.env.DEV && !fallbackWarned) {
    fallbackWarned = true;
    console.warn("[ui/qr] decoder fallback", "jsqr");
  }
  let canvas: HTMLCanvasElement | undefined;
  return async (video) => {
    const width = video.videoWidth;
    const height = video.videoHeight;
    if (width === 0 || height === 0) return null;
    canvas ??= document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(video, 0, 0, width, height);
    const image = context.getImageData(0, 0, width, height);
    const jsQR = await loadJsQr();
    return jsQR(image.data, width, height, { inversionAttempts: "dontInvert" })?.data ?? null;
  };
}

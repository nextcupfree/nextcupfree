// A camera without hardware: getUserMedia returns a canvas stream that keeps painting the picture
// the test puts in front of it (a QR code made with uqr). Permission handling, the <video>, the
// frame grabbing and the QR decoder of the app stay real. BarcodeDetector is removed, so the
// decoder used is jsQR, the fallback of browsers without the Barcode Detection API.
import type { BrowserContext, Page } from "@playwright/test";
import { encode } from "uqr";

/** Runs in the page before any app script; serialized by Playwright, so it must be self-contained. */
function stubCamera(): void {
  delete (window as { BarcodeDetector?: unknown }).BarcodeDetector;
  const state = window as unknown as { e2eCameraImage?: HTMLImageElement };
  const media = navigator.mediaDevices;
  if (!media) return;
  media.getUserMedia = async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 480;
    canvas.height = 480;
    const context = canvas.getContext("2d");
    const paint = () => {
      if (!context) return;
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      const image = state.e2eCameraImage;
      if (image?.complete) context.drawImage(image, 40, 40, 400, 400);
    };
    paint();
    setInterval(paint, 100);
    return canvas.captureStream(10);
  };
}

export async function installCameraStub(context: BrowserContext): Promise<void> {
  await context.addInitScript(stubCamera);
}

/** An SVG data URL of a QR code holding `text`, black on white with a quiet zone. */
export function qrDataUrl(text: string): string {
  const { data, size } = encode(text, { border: 4 });
  const cells: string[] = [];
  data.forEach((row, y) => row.forEach((dark, x) => dark && cells.push(`M${x} ${y}h1v1h-1z`)));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${cells.join("")}" fill="#000"/></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

/** Puts a QR code with `text` in front of the stub camera of `page`. */
export async function showToCamera(page: Page, text: string): Promise<void> {
  await page.evaluate(async (src) => {
    const image = new Image();
    image.src = src;
    await image.decode();
    (window as unknown as { e2eCameraImage?: HTMLImageElement }).e2eCameraImage = image;
  }, qrDataUrl(text));
}

/** Takes the picture away: a scanner opened after this sees a blank frame, not the previous code. */
export async function clearCamera(page: Page): Promise<void> {
  await page.evaluate(() => {
    delete (window as unknown as { e2eCameraImage?: HTMLImageElement }).e2eCameraImage;
  });
}

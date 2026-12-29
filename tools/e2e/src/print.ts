// Checks of printed pages: PDF page sizes, cut-off texts and QR codes read back from the screen.
import type { Locator, Page } from "@playwright/test";
import jsQR from "jsqr";

/** Page sizes in points, read from the `/MediaBox` of every page of the PDF. */
export async function pdfPages(page: Page): Promise<{ width: number; height: number }[]> {
  const pdf = (await page.pdf({ preferCSSPageSize: true, format: "A4" })).toString("latin1");
  return [...pdf.matchAll(/\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/g)].map((box) => ({ width: Number(box[1]), height: Number(box[2]) }));
}

/** Elements of the printed copies that stick out of their copy or of the page. */
export async function clipped(page: Page): Promise<string[]> {
  return page.locator(".ncf-print-page").evaluateAll((sheets) => sheets.flatMap((sheet) => {
    const out: string[] = [];
    const frame = sheet.getBoundingClientRect();
    for (const copy of sheet.querySelectorAll(".ncf-print-page__copy")) {
      const box = copy.getBoundingClientRect();
      if (box.bottom > frame.bottom + 1 || box.right > frame.right + 1) out.push("copy outside the page");
      for (const element of copy.querySelectorAll("p, h2, svg")) {
        const inner = element.getBoundingClientRect();
        const outside = inner.top < box.top - 1 || inner.bottom > box.bottom + 1 || inner.left < box.left - 1 || inner.right > box.right + 1;
        if (outside || element.scrollWidth > element.clientWidth + 1) out.push(element.textContent || element.tagName);
      }
    }
    return out;
  }));
}

/** Width on paper, in millimetres, of the dark part of the first QR code (without its white border). */
export async function printedQrWidth(page: Page): Promise<number> {
  await page.emulateMedia({ media: "print" });
  const box = await page.locator("svg.ncf-qr-code path").first().boundingBox();
  await page.emulateMedia({ media: null });
  return ((box?.width ?? 0) * 25.4) / 96;
}

/** Decodes a QR code as it is drawn on the screen. */
export async function decodeQr(qr: Locator): Promise<string | undefined> {
  const png = (await qr.screenshot()).toString("base64");
  const image = await qr.page().evaluate(async (data) => {
    const picture = new Image();
    picture.src = `data:image/png;base64,${data}`;
    await picture.decode();
    const canvas = document.createElement("canvas");
    canvas.width = picture.width;
    canvas.height = picture.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("no 2d context");
    context.drawImage(picture, 0, 0);
    return { pixels: [...context.getImageData(0, 0, canvas.width, canvas.height).data], width: canvas.width, height: canvas.height };
  }, png);
  return jsQR(new Uint8ClampedArray(image.pixels), image.width, image.height)?.data;
}

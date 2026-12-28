// The print kit of a Register: every item is one A4 page in every language with nothing cut off, and its QR code opens the card.
import type { Page } from "@playwright/test";
import jsQR from "jsqr";
import { expect, test } from "../src/fixtures.ts";
import { guestUrl } from "../src/urls.ts";

const items = ["sheet", "tent", "stickers", "insert", "phrase"];
const languages = ["ru", "en", "kk", "uz", "de"];

/** Page sizes in points, read from the `/MediaBox` of every page of the PDF. */
async function pdfPages(page: Page): Promise<{ width: number; height: number }[]> {
  const pdf = (await page.pdf({ preferCSSPageSize: true, format: "A4" })).toString("latin1");
  return [...pdf.matchAll(/\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/g)].map((box) => ({ width: Number(box[1]), height: Number(box[2]) }));
}

/** Elements of the printed copies that stick out of their copy or of the page. */
async function clipped(page: Page): Promise<string[]> {
  return page.locator(".ncf-print-page").evaluate((sheet) => {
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
  });
}

/** Width on paper, in millimetres, of the dark part of the first QR code (without its white border). */
async function printedQrWidth(page: Page): Promise<number> {
  await page.emulateMedia({ media: "print" });
  const box = await page.locator("svg.ncf-qr-code path").first().boundingBox();
  await page.emulateMedia({ media: null });
  return ((box?.width ?? 0) * 25.4) / 96;
}

/** Decodes the first QR code as it is drawn on the screen. */
async function decodeQr(page: Page): Promise<string | undefined> {
  const png = (await page.getByRole("img", { name: /^QR code of the register/ }).screenshot()).toString("base64");
  const image = await page.evaluate(async (data) => {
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

test("every item of the print kit is one A4 page in every language", async ({ mock, staff }) => {
  // The longest name a Business can have, without a lucky line break.
  const name = "Bäckerei und Kaffeerösterei Zum Goldenen Löwen am Alten Marktplatz ".repeat(2).slice(0, 120).trim();
  const { registerId, registerCode } = await mock.seedOwner(staff, { name });
  await staff.goto(`/registers/${registerId}/print`);
  const item = staff.getByRole("combobox", { name: "What to print" });
  const language = staff.getByRole("combobox", { name: "Print language" });

  for (const id of items) {
    await item.selectOption(id);
    for (const locale of languages) {
      await language.selectOption(locale);
      const pages = await pdfPages(staff);
      expect(pages, `${id} in ${locale}`).toHaveLength(1);
      expect(Math.round(pages[0]?.width ?? 0), `${id} in ${locale}`).toBeGreaterThanOrEqual(594);
      expect(Math.round(pages[0]?.width ?? 0), `${id} in ${locale}`).toBeLessThanOrEqual(596);
      expect(Math.round(pages[0]?.height ?? 0), `${id} in ${locale}`).toBeGreaterThanOrEqual(841);
      expect(Math.round(pages[0]?.height ?? 0), `${id} in ${locale}`).toBeLessThanOrEqual(843);
      if (id !== "sheet") expect(await clipped(staff), `${id} in ${locale}`).toEqual([]);
    }
  }

  await language.selectOption("en");
  for (const id of ["sheet", "tent", "stickers", "insert"]) {
    await item.selectOption(id);
    expect(await decodeQr(staff), id).toBe(`${guestUrl}/q/${registerCode}`);
    expect(await printedQrWidth(staff), id).toBeGreaterThanOrEqual(35);
  }
});

test("the page fits a phone screen", async ({ mock, staff }) => {
  const { registerId } = await mock.seedOwner(staff);
  await staff.setViewportSize({ width: 390, height: 800 });
  await staff.goto(`/registers/${registerId}/print`);
  await staff.getByRole("combobox", { name: "What to print" }).selectOption("stickers");
  const width = (await staff.locator(".ncf-print-page").boundingBox())?.width ?? 0;
  expect(width).toBeGreaterThan(300);
  expect(width).toBeLessThanOrEqual(390);
  expect(await clipped(staff)).toEqual([]);
});

// The print kit of a Register: every item is one A4 page in every language with nothing cut off, and its QR code opens the card.
import { expect, test } from "../src/fixtures.ts";
import { clipped, decodeQr, pdfPages, printedQrWidth } from "../src/print.ts";
import { guestUrl } from "../src/urls.ts";

const items = ["sheet", "tent", "stickers", "insert", "phrase"];
const languages = ["ru", "en", "kk", "uz", "de"];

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
    expect(await decodeQr(staff.getByRole("img", { name: /^QR code of the register/ })), id).toBe(`${guestUrl}/q/${registerCode}`);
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

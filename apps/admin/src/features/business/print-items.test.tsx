import { I18nProvider, type Locale } from "@nextcupfree/ui";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PrintItem, printItemIds, type PrintItemId } from "./print-items.tsx";

function renderItem(item: PrintItemId, locale: Locale = "en") {
  return render(
    <I18nProvider locale={locale}>
      <PrintItem item={item} businessName="Кофейня A" locationName="Ленина, 1" register={{ name: "Касса 1", code: "AB12CD34EF" }} />
    </I18nProvider>,
  ).container;
}

const qrName = "QR code of the register “Касса 1”";

describe("PrintItem", () => {
  it.each([
    ["sheet", 1],
    ["tent", 2],
    ["stickers", 12],
    ["insert", 4],
  ] as const)("%s has %i QR codes, one of them for screen readers", (item, copies) => {
    const container = renderItem(item);
    expect(container.querySelectorAll("svg.ncf-qr-code")).toHaveLength(copies);
    expect(screen.getAllByRole("img", { name: qrName })).toHaveLength(1);
    expect(screen.getAllByText("Кофейня A", { ignore: "[aria-hidden] *" })).toHaveLength(1);
  });

  it.each(["sheet", "tent", "insert"] as const)("%s shows the link of the Register code", (item) => {
    renderItem(item);
    expect(screen.getAllByText("guest.test/q/AB12CD34EF").length).toBeGreaterThan(0);
  });

  it("every sticker shows the Register code, to tell the stickers of two Registers apart", () => {
    renderItem("stickers");
    expect(screen.getAllByText("AB12CD34EF")).toHaveLength(12);
  });

  it("the Cashier phrase has no QR code: the card stays on the Cashier's side", () => {
    const container = renderItem("phrase");
    expect(container.querySelector("svg")).toBeNull();
    expect(screen.getAllByRole("heading", { name: "What to say to the guest" })).toHaveLength(1);
  });

  it.each(printItemIds)("%s is written in the language around it", (item) => {
    const german = renderItem(item, "de").textContent;
    expect(german).not.toBe(renderItem(item, "en").textContent);
  });

  it("the insert promises no Stamp for scanning at home", () => {
    const container = renderItem("insert");
    expect(within(container).getAllByText(/Next time, scan the code at the counter/).length).toBeGreaterThan(0);
  });
});

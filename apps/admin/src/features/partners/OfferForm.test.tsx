import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Partner, ProgramEntity } from "../../shared/types.ts";
import { docsProgram, errorBody, fakeServer, ownerSession, partner, renderWithProviders, type Handler } from "../../test-utils.tsx";
import { OfferForm } from "./OfferForm.tsx";

const twoCounters = docsProgram({
  id: "prg_2",
  attrs: { public: { title: "Кофе и выпечка" } },
  counters: {
    stamps: { maxPerOperation: 3, maxPerDay: 5, cooldownMinutes: 0, welcome: 1 },
    bonus: { maxPerOperation: 3, maxPerDay: 5, cooldownMinutes: 0 },
  },
  rewards: [
    { id: "free-coffee", counter: "stamps", cost: 6 },
    { id: "free-bun", counter: "bonus", cost: 4 },
  ],
});

function setup({ current = partner(), programs = [docsProgram()], handler }: { current?: Partner; programs?: ProgramEntity[]; handler?: Handler } = {}) {
  const server = fakeServer({ "PATCH /entities/partner/prt_1": handler ?? ((call) => ({ body: { ...current, ...(call.body as object) } })) });
  const onSaved = vi.fn();
  const onCancel = vi.fn();
  renderWithProviders(<OfferForm partner={current} programs={programs} onSaved={onSaved} onCancel={onCancel} />, { server, session: ownerSession() });
  return { server, onSaved, onCancel, patches: () => server.find("PATCH /entities/partner/prt_1") };
}

async function type(field: HTMLElement, value: string) {
  await userEvent.clear(field);
  await userEvent.type(field, value);
}

const save = () => userEvent.click(screen.getByRole("button", { name: "Save offer" }));

describe("OfferForm", () => {
  it("writes an offer with an address and a bonus", async () => {
    const { patches, onSaved } = setup();
    const text = screen.getByLabelText("Offer text");
    expect(text.getAttribute("maxlength")).toBe("140");
    expect(screen.getByText("0/140")).toBeTruthy();
    await type(text, "Кофе со скидкой 10%");
    expect(screen.getByText("19/140")).toBeTruthy();
    const address = screen.getByLabelText("Address (optional)");
    expect(address.getAttribute("maxlength")).toBe("120");
    await type(address, "ул. Ленина, 1");
    await userEvent.click(screen.getByRole("switch", { name: "Bonus with the first purchase" }));
    expect((screen.getByLabelText("Program") as HTMLSelectElement).value).toBe("prg_1");
    // One counter: nothing to choose.
    expect(screen.queryByLabelText("Counter")).toBeNull();
    await type(screen.getByLabelText("Amount"), "2");
    await save();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(patches()[0]?.body).toEqual({ myOffer: { text: "Кофе со скидкой 10%", address: "ул. Ленина, 1", bonus: { programId: "prg_1", counter: "stamps", amount: 2 } } });
  });

  it("needs the text and sends nothing without it", async () => {
    const { patches } = setup();
    await type(screen.getByLabelText("Address (optional)"), "ул. Ленина, 1");
    await save();
    expect(await screen.findByText("Enter the offer text.")).toBeTruthy();
    expect(patches()).toHaveLength(0);
  });

  it("trims the text and leaves out an empty address", async () => {
    const { patches, onSaved } = setup();
    await type(screen.getByLabelText("Offer text"), "  Букет к кофе  ");
    await type(screen.getByLabelText("Address (optional)"), "   ");
    await save();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(patches()[0]?.body).toEqual({ myOffer: { text: "Букет к кофе" } });
  });

  it("asks for the counter when the program has several", async () => {
    const { patches, onSaved } = setup({ programs: [docsProgram(), twoCounters] });
    await type(screen.getByLabelText("Offer text"), "Булочка в подарок");
    await userEvent.click(screen.getByRole("switch", { name: "Bonus with the first purchase" }));
    await userEvent.selectOptions(screen.getByLabelText("Program"), "prg_2");
    await userEvent.selectOptions(screen.getByLabelText("Counter"), "bonus");
    await type(screen.getByLabelText("Amount"), "1");
    await save();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(patches()[0]?.body).toEqual({ myOffer: { text: "Булочка в подарок", bonus: { programId: "prg_2", counter: "bonus", amount: 1 } } });
  });

  it("checks the amount: 1 to 1000, and with welcome below the cheapest reward", async () => {
    const { patches } = setup({ programs: [docsProgram({ rewards: [] })] });
    await type(screen.getByLabelText("Offer text"), "Кофе со скидкой");
    await userEvent.click(screen.getByRole("switch", { name: "Bonus with the first purchase" }));
    await type(screen.getByLabelText("Amount"), "1001");
    await save();
    expect(await screen.findByText("From 1 to 1000.")).toBeTruthy();
    expect(patches()).toHaveLength(0);
  });

  it("refuses a bonus that with the welcome stamps reaches the cheapest reward", async () => {
    const { patches } = setup();
    await type(screen.getByLabelText("Offer text"), "Кофе со скидкой");
    await userEvent.click(screen.getByRole("switch", { name: "Bonus with the first purchase" }));
    // welcome 1 + 5 = the cheapest reward (6).
    await type(screen.getByLabelText("Amount"), "5");
    await save();
    expect(await screen.findByText("Welcome plus the bonus must be less than the cheapest reward (6).")).toBeTruthy();
    expect(patches()).toHaveLength(0);
  });

  it("shows the server's tooLarge at the amount", async () => {
    const { patches } = setup({
      handler: () => ({ status: 400, body: errorBody("VALIDATION_FAILED", { field: "myOffer.bonus.amount", reason: "tooLarge" }) }),
    });
    await type(screen.getByLabelText("Offer text"), "Кофе со скидкой");
    await userEvent.click(screen.getByRole("switch", { name: "Bonus with the first purchase" }));
    await type(screen.getByLabelText("Amount"), "2");
    await save();
    expect(await screen.findByText("Welcome plus the bonus must be less than the cheapest reward (6).")).toBeTruthy();
    expect(patches()).toHaveLength(1);
  });

  it.each([
    ["myOffer.text", "Offer text", "Up to 140 characters, without control characters."],
    ["myOffer.address", "Address (optional)", "Up to 120 characters, without control characters."],
  ])("maps a refused %s to its field", async (field, label, message) => {
    setup({ handler: () => ({ status: 400, body: errorBody("VALIDATION_FAILED", { field }) }) });
    await type(screen.getByLabelText("Offer text"), "Кофе со скидкой");
    await save();
    expect(await screen.findByText(message)).toBeTruthy();
    expect(screen.getByLabelText(label).getAttribute("aria-invalid")).toBe("true");
  });

  it("maps a refused program to the program field", async () => {
    setup({ handler: () => ({ status: 400, body: errorBody("VALIDATION_FAILED", { field: "myOffer.bonus.programId" }) }) });
    await type(screen.getByLabelText("Offer text"), "Кофе со скидкой");
    await userEvent.click(screen.getByRole("switch", { name: "Bonus with the first purchase" }));
    await type(screen.getByLabelText("Amount"), "2");
    await save();
    expect(await screen.findByText("Choose an active program.")).toBeTruthy();
  });

  it("says when the partnership has already ended", async () => {
    setup({ handler: () => ({ status: 404, body: errorBody("NOT_FOUND") }) });
    await type(screen.getByLabelText("Offer text"), "Кофе со скидкой");
    await save();
    expect(await screen.findByText("The partnership has already ended.")).toBeTruthy();
  });

  it("starts from the saved offer and removes it with null", async () => {
    const current = partner({ myOffer: { text: "Кофе со скидкой 10%", address: "ул. Ленина, 1", bonus: { programId: "prg_1", counter: "stamps", amount: 2 } } });
    const { patches, onSaved } = setup({ current, handler: () => ({ body: partner() }) });
    expect((screen.getByLabelText("Offer text") as HTMLTextAreaElement).value).toBe("Кофе со скидкой 10%");
    expect((screen.getByLabelText("Address (optional)") as HTMLInputElement).value).toBe("ул. Ленина, 1");
    expect(screen.getByRole("switch", { name: "Bonus with the first purchase" }).getAttribute("aria-checked")).toBe("true");
    expect((screen.getByLabelText("Amount") as HTMLInputElement).value).toBe("2");
    await userEvent.click(screen.getByRole("button", { name: "Remove offer" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(partner()));
    expect(patches()[0]?.body).toEqual({ myOffer: null });
  });

  it("has no remove button without a saved offer, and cancels", async () => {
    const { onCancel } = setup();
    expect(screen.queryByRole("button", { name: "Remove offer" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalled();
  });

  it("says when no program can take a bonus", async () => {
    setup({ programs: [] });
    await userEvent.click(screen.getByRole("switch", { name: "Bonus with the first purchase" }));
    expect(screen.getByText("No active programs for a bonus.")).toBeTruthy();
  });
});

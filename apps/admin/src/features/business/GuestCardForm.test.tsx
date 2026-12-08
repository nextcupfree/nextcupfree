import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { business, errorBody, fakeServer, ownerSession, renderWithProviders, type Handler } from "../../test-utils.tsx";
import { GuestCardForm } from "./GuestCardForm.tsx";

const current = { promoText: "Какао за полцены", promoUrl: "https://example.com/menu", reviewUrl: "https://yandex.ru/maps/org/1" };
const session = () => ({ ...ownerSession(), business: { ...business, attrs: { public: { brandColor: "#6b3e26", ...current } } } });

function open(handlers: Record<string, Handler> = {}) {
  const server = fakeServer(handlers);
  renderWithProviders(<GuestCardForm />, { server, session: session() });
  return { server, form: screen.getByRole("form", { name: "Guest card" }) };
}

async function retype(form: HTMLElement, label: string, value: string) {
  const field = within(form).getByLabelText(label);
  await userEvent.clear(field);
  if (value) await userEvent.type(field, value);
}

const patches = (server: ReturnType<typeof fakeServer>) => server.find("PATCH /entities/business/bus_1/attrs");

describe("GuestCardForm", () => {
  it("shows the current public attrs", () => {
    const { form } = open();
    expect((within(form).getByLabelText("Promo text") as HTMLInputElement).value).toBe("Какао за полцены");
    expect((within(form).getByLabelText("Promo link") as HTMLInputElement).value).toBe("https://example.com/menu");
    expect((within(form).getByLabelText("Show until") as HTMLInputElement).value).toBe("");
    expect((within(form).getByLabelText("Review link") as HTMLInputElement).value).toBe("https://yandex.ru/maps/org/1");
    expect(within(form).getByText("16/140")).toBeTruthy();
    expect((within(form).getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("saves only the changed keys, emptied ones as null, and keeps them in the session", async () => {
    const { server, form } = open({
      "PATCH /entities/business/bus_1/attrs": () => ({
        body: { public: { brandColor: "#6b3e26", promoText: "Скидка 10%", reviewUrl: "https://yandex.ru/maps/org/1", promoUntil: "2099-01-31" } },
      }),
    });
    await retype(form, "Promo text", "Скидка 10%");
    await retype(form, "Promo link", "");
    fireEvent.change(within(form).getByLabelText("Show until"), { target: { value: "2099-01-31" } });
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));
    expect(await within(form).findByText("Saved.")).toBeTruthy();
    expect(patches(server).map((c) => c.body)).toEqual([
      { scope: "public", patch: { promoText: "Скидка 10%", promoUrl: null, promoUntil: "2099-01-31" } },
    ]);
    await waitFor(() => expect((within(form).getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true));
  });

  it("refuses invalid values without a request", async () => {
    const { server, form } = open();
    await retype(form, "Promo link", "http://example.com");
    await retype(form, "Review link", "javascript:alert(1)");
    fireEvent.change(within(form).getByLabelText("Promo text"), { target: { value: "x".repeat(141) } });
    fireEvent.change(within(form).getByLabelText("Show until"), { target: { value: "2020-01-01" } });
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));
    expect(within(form).getByText("At most 140 characters.")).toBeTruthy();
    expect(within(form).getAllByText("Enter a link that starts with https://.")).toHaveLength(2);
    expect(within(form).getByText("This date has passed.")).toBeTruthy();
    expect(patches(server)).toHaveLength(0);
  });

  it("says the card is too long when the attrs quota is exceeded", async () => {
    const { form } = open({
      "PATCH /entities/business/bus_1/attrs": () => ({ status: 422, body: errorBody("QUOTA_EXCEEDED", { quota: "attrs.maxBytes", limit: 4096 }) }),
    });
    await retype(form, "Promo text", "Новый текст");
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));
    expect(await within(form).findByText("The guest card texts are too long. Shorten them.")).toBeTruthy();
  });

  it("marks the field the server refused", async () => {
    const { form } = open({
      "PATCH /entities/business/bus_1/attrs": () => ({ status: 400, body: errorBody("VALIDATION_FAILED", { field: "patch.reviewUrl" }) }),
    });
    await retype(form, "Review link", "https://example.com/r");
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));
    expect(await within(form).findByText("Check this field.")).toBeTruthy();
  });
});

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { card, cardsState, customer, errorBody, fakeServer, renderApp } from "../../test-utils.tsx";
import { clearAppStorage } from "./delete-data.ts";
import { operator, operatorPlaceholder, operatorPlaceholders } from "./operator.ts";
import { PolicyPage } from "./PolicyPage.tsx";

afterEach(() => {
  delete (navigator as { serviceWorker?: unknown }).serviceWorker;
});

const filled = {
  name: "ИП Иванов И. И.",
  registration: "ОГРНИП 300000000000000",
  address: "Москва",
  contactEmail: "privacy@example.com",
  effectiveDate: "2027-01-01",
};

describe("Delete my data", () => {
  it("erases on the server, unsubscribes push, clears storage but the language, and goes home", async () => {
    const unsubscribe = vi.fn(async () => true);
    const registration = { pushManager: { getSubscription: async () => ({ unsubscribe }) } };
    Object.defineProperty(navigator, "serviceWorker", { value: { getRegistration: async () => registration }, configurable: true });
    localStorage.setItem("ncf.locale", "en");
    localStorage.setItem("ncf.hint.installed", "1");
    localStorage.setItem("other.app", "x");
    let deleted = false;
    const server = fakeServer({
      "GET /guest/cards": () => (deleted ? { status: 401, body: errorBody("UNAUTHENTICATED") } : { body: { cards: [card()] } }),
      "GET /guest/recovery": () => ({ body: { passkeys: [], social: [] } }),
      "DELETE /guest": () => {
        deleted = true;
        return { status: 204 };
      },
    });
    const { router } = renderApp({ route: "/settings", server, cards: cardsState([card()]) });
    await userEvent.click(await screen.findByRole("button", { name: "Delete my data" }));
    expect(server.find("DELETE /guest")).toHaveLength(0);
    await userEvent.click(screen.getByRole("button", { name: "Yes, delete" }));
    expect(await screen.findByText("Your data has been deleted.")).toBeTruthy();
    expect(server.find("DELETE /guest")).toHaveLength(1);
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("ncf.locale")).toBe("en");
    expect(localStorage.getItem("ncf.hint.installed")).toBeNull();
    expect(localStorage.getItem("other.app")).toBe("x");
    expect(router.state.location.pathname).toBe("/");
    // The home page reloads cards after the erase: none may come back.
    await waitFor(() => expect(server.find("GET /guest/cards").length).toBeGreaterThan(1));
    expect(screen.queryByText("Кофейня A")).toBeNull();
  });

  it("can be cancelled", async () => {
    const server = fakeServer({ "GET /guest/recovery": () => ({ body: { passkeys: [], social: [] } }) });
    renderApp({ route: "/settings", server });
    await userEvent.click(await screen.findByRole("button", { name: "Delete my data" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("button", { name: "Yes, delete" })).toBeNull();
    expect(server.find("DELETE /guest")).toHaveLength(0);
  });
});

describe("SettingsPage", () => {
  it("lists businesses with a Marketing consent", async () => {
    const subscribed = card({ customer: customer({ pushReady: true }), marketingConsent: true });
    const server = fakeServer({
      "GET /guest/cards": () => ({ body: { cards: [subscribed] } }),
      "GET /guest/recovery": () => ({ body: { passkeys: [], social: [] } }),
    });
    renderApp({ route: "/settings", server, cards: cardsState([subscribed]) });
    expect(await screen.findByRole("switch", { name: "Receive offers and news from “Кофейня A”" })).toBeTruthy();
    expect(within(screen.getByRole("main")).getByRole("link", { name: "Privacy policy" }).getAttribute("href")).toBe("/privacy");
  });

  it("says when there are no consents", async () => {
    const server = fakeServer({ "GET /guest/recovery": () => ({ body: { passkeys: [], social: [] } }) });
    renderApp({ route: "/settings", server });
    expect(await screen.findByText("You are not subscribed to notifications from any business.")).toBeTruthy();
  });
});

describe("PolicyPage", () => {
  it.each([
    ["ru", "Что мы храним", "Оператор персональных данных — ИП Иванов И. И."],
    ["en", "What we store", "The personal data operator is ИП Иванов И. И."],
  ] as const)("renders the %s policy with operator details", async (locale, heading, operatorLine) => {
    renderApp({ route: "/p", locale, routes: [{ path: "/p", element: <PolicyPage details={filled} /> }] });
    expect(await screen.findByRole("heading", { name: heading })).toBeTruthy();
    expect(screen.getByText(new RegExp(operatorLine.replace(/[.()]/g, "\\$&")))).toBeTruthy();
    expect(screen.getAllByText(/privacy@example\.com/).length).toBeGreaterThan(0);
  });

  it.each([
    ["ru", "Что мы храним", /^День и месяц рождения, если/],
    ["en", "What we store", /^Your birthday \(day and month\), if/],
  ] as const)("the %s policy explains the birthday: what, why, how to delete", async (locale, heading, line) => {
    renderApp({ route: "/p", locale, routes: [{ path: "/p", element: <PolicyPage details={filled} /> }] });
    await screen.findByRole("heading", { name: heading });
    expect(screen.getByText(line)).toBeTruthy();
  });

  it("shows placeholders as not specified", async () => {
    renderApp({ route: "/privacy" });
    expect(await screen.findByText(/The personal data operator is not specified/)).toBeTruthy();
  });
});

describe("operator details", () => {
  it("lists placeholders for the release build check", () => {
    expect(operatorPlaceholders(filled)).toEqual([]);
    expect(operatorPlaceholders({ ...filled, contactEmail: operatorPlaceholder })).toEqual(["contactEmail"]);
    expect(operatorPlaceholders(operator).length).toBeGreaterThan(0);
  });
});

describe("clearAppStorage", () => {
  it("removes every ncf.* key except the language", async () => {
    for (const key of ["ncf.a", "ncf.b", "ncf.c", "ncf.locale"]) localStorage.setItem(key, "1");
    clearAppStorage();
    await waitFor(() => expect(Object.keys(localStorage)).toEqual(["ncf.locale"]));
  });
});

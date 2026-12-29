import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { card, cardsState, customer, errorBody, fakeServer, renderApp } from "../../test-utils.tsx";
import { savedCardsKey, toSavedCard, writeSavedCards } from "../../shared/saved-cards.ts";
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
    localStorage.setItem(savedCardsKey, "saved");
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
    expect(localStorage.getItem(savedCardsKey)).toBeNull();
    expect(router.state.location.pathname).toBe("/");
    // The home page reloads cards after the erase: none may come back.
    await waitFor(() => expect(server.find("GET /guest/cards").length).toBeGreaterThan(1));
    expect(screen.queryByText("Кофейня A")).toBeNull();
    expect(localStorage.getItem(savedCardsKey)).toBeNull();
  });

  it("warns about paid servings before the erase", async () => {
    const pack = { id: "ppk_1", title: "10 кофе", units: 10, left: 7, price: { amount: 160000, currency: "RUB" as const }, status: "active" as const, createdAt: "2026-12-29T10:00:00Z" };
    const mine = card({ customer: customer({ packs: [pack, { ...pack, id: "ppk_2", title: "Пустой", left: 0, status: "used" }] }) });
    const server = fakeServer({ "GET /guest/cards": () => ({ body: { cards: [mine] } }), "GET /guest/recovery": () => ({ body: { passkeys: [], social: [] } }) });
    renderApp({ route: "/settings", server, cards: cardsState([mine]) });
    await userEvent.click(await screen.findByRole("button", { name: "Delete my data" }));
    expect(screen.getByText(/You will lose servings you have paid for/)).toBeTruthy();
    expect(screen.getByText("Кофейня A: 10 кофе, 7 left")).toBeTruthy();
    expect(screen.queryByText(/Пустой/)).toBeNull();
  });

  describe("when the cards are not loaded", () => {
    const pack = { id: "ppk_1", title: "10 кофе", units: 10, left: 7, price: { amount: 160000, currency: "RUB" as const }, status: "active" as const, createdAt: "2026-12-29T10:00:00Z" };
    const mine = card({ customer: customer({ packs: [pack] }) });
    const recovery = { "GET /guest/recovery": () => ({ body: { passkeys: [], social: [] } }) };
    const erase = () => screen.getByRole("button", { name: "Yes, delete" }) as HTMLButtonElement;

    it("waits for them before the erase", async () => {
      let answer = () => {};
      const held = new Promise<void>((resolve) => (answer = resolve));
      const server = fakeServer({ ...recovery, "GET /guest/cards": async () => (await held, { body: { cards: [mine] } }) });
      renderApp({ route: "/settings", server });
      await userEvent.click(await screen.findByRole("button", { name: "Delete my data" }));
      expect(erase().disabled).toBe(true);
      answer();
      expect(await screen.findByText("Кофейня A: 10 кофе, 7 left")).toBeTruthy();
      expect(erase().disabled).toBe(false);
    });

    it("says that paid servings could not be checked and still lets the guest delete", async () => {
      const server = fakeServer({ ...recovery, "GET /guest/cards": () => ({ status: 500, body: errorBody("INTERNAL") }) });
      renderApp({ route: "/settings", server });
      await userEvent.click(await screen.findByRole("button", { name: "Delete my data" }));
      expect(await screen.findByText(/We could not check/)).toBeTruthy();
      expect(erase().disabled).toBe(false);
    });

    it("lists the packs of the saved cards", async () => {
      writeSavedCards({ bus_1: toSavedCard(mine, 1000) });
      const server = fakeServer({ ...recovery, "GET /guest/cards": () => ({ status: 500, body: errorBody("INTERNAL") }) });
      renderApp({ route: "/settings", server });
      await userEvent.click(await screen.findByRole("button", { name: "Delete my data" }));
      expect(await screen.findByText("Кофейня A: 10 кофе, 7 left")).toBeTruthy();
      expect(screen.getByText(/We could not check/)).toBeTruthy();
    });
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

  it("«Показать предложения партнёров» restores the hidden partner blocks", async () => {
    localStorage.setItem("ncf.partners.hidden.bus_1", "1");
    localStorage.setItem("ncf.partners.hidden.bus_2", "1");
    localStorage.setItem("ncf.review.bus_1", "1");
    const server = fakeServer({ "GET /guest/recovery": () => ({ body: { passkeys: [], social: [] } }) });
    renderApp({ route: "/settings", server, locale: "ru" });
    await userEvent.click(await screen.findByRole("button", { name: "Показать предложения партнёров" }));
    expect(await screen.findByText("Предложения партнёров снова видны на картах.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Показать предложения партнёров" })).toBeNull();
    expect(localStorage.getItem("ncf.partners.hidden.bus_1")).toBeNull();
    expect(localStorage.getItem("ncf.partners.hidden.bus_2")).toBeNull();
    expect(localStorage.getItem("ncf.review.bus_1")).toBe("1");
  });

  it("offers to show partner offers only while some are hidden", async () => {
    const server = fakeServer({ "GET /guest/recovery": () => ({ body: { passkeys: [], social: [] } }) });
    renderApp({ route: "/settings", server });
    await screen.findByText("You are not subscribed to notifications from any business.");
    expect(screen.queryByRole("button", { name: "Show partner offers" })).toBeNull();
  });

  it("restores a block hidden on the card", async () => {
    const offer = { partnerId: "ptn_1", business: { id: "bus_2", name: "Пекарня B", branding: false }, text: "Круассаны", hasCard: false };
    const withOffer = card({ partnerOffers: [offer] });
    const server = fakeServer({
      "GET /guest/cards": () => ({ body: { cards: [withOffer] } }),
      "GET /guest/recovery": () => ({ body: { passkeys: [], social: [] } }),
    });
    const { router } = renderApp({ route: "/cards/bus_1", server, cards: cardsState([withOffer]) });
    await userEvent.click(within(await screen.findByRole("region", { name: "Partners" })).getByRole("button", { name: "Hide" }));
    expect(screen.queryByRole("region", { name: "Partners" })).toBeNull();
    await router.navigate("/settings");
    await userEvent.click(await screen.findByRole("button", { name: "Show partner offers" }));
    await router.navigate("/cards/bus_1");
    expect(await screen.findByRole("region", { name: "Partners" })).toBeTruthy();
  });
});

describe("PolicyPage", () => {
  it.each([
    ["ru", "Что мы храним", "Оператор персональных данных — ИП Иванов И. И."],
    ["en", "What we store", "The personal data operator is ИП Иванов И. И."],
    ["kk", "Біз не сақтаймыз", "Дербес деректер операторы — ИП Иванов И. И."],
    ["uz", "Biz nimani saqlaymiz", "Shaxsiy maʼlumotlar operatori — ИП Иванов И. И."],
    ["de", "Was wir speichern", "Verantwortlich für die Verarbeitung personenbezogener Daten ist ИП Иванов И. И."],
  ] as const)("renders the %s policy with operator details", async (locale, heading, operatorLine) => {
    renderApp({ route: "/p", locale, routes: [{ path: "/p", element: <PolicyPage details={filled} /> }] });
    expect(await screen.findByRole("heading", { name: heading })).toBeTruthy();
    expect(screen.getByText(new RegExp(operatorLine.replace(/[.()]/g, "\\$&")))).toBeTruthy();
    expect(screen.getAllByText(/privacy@example\.com/).length).toBeGreaterThan(0);
  });

  it.each([
    ["ru", "Что мы храним", /^День и месяц рождения, если/],
    ["en", "What we store", /^Your birthday \(day and month\), if/],
    ["kk", "Біз не сақтаймыз", /^Сыйлық алу үшін мекеменің картасында көрсеткен болсаңыз, туған күніңіз/],
    ["uz", "Biz nimani saqlaymiz", /^Sovgʻa olish uchun muassasa kartasida kiritgan boʻlsangiz, tugʻilgan kuningiz/],
    ["de", "Was wir speichern", /^Tag und Monat Ihres Geburtstags, falls/],
  ] as const)("the %s policy explains the birthday: what, why, how to delete", async (locale, heading, line) => {
    renderApp({ route: "/p", locale, routes: [{ path: "/p", element: <PolicyPage details={filled} /> }] });
    await screen.findByRole("heading", { name: heading });
    expect(screen.getByText(line)).toBeTruthy();
  });

    it.each([
    ["ru", /^Имя, если вы указали его.+видят сотрудники этого заведения.+Удалить или изменить имя можно/, /^Мы не спрашиваем телефон и год рождения .+ Имя — только если вы сами/, /^Пока .+ Имя и день рождения — пока вы их не удалите/],
    ["en", /^Your name, if you entered it.+staff of that business see it.+delete or change the name/, /^We do not ask for your phone number or year of birth.+ Your name only if you/, /Your name and birthday: until you delete them/],
    ["kk", /болсаңыз, атыңыз: .+осы мекеменің қызметкерлері көреді.+жоюға/, /^Біз телефоныңызды және туған жылыңызды сұрамаймыз.+Атыңыз — тек өзіңіз/, /Атыңыз бен туған күніңіз — оларды жойғаныңызша/],
    ["uz", /boʻlsangiz, ismingiz: .+shu muassasa xodimlari koʻradi.+oʻchirish/, /^Biz telefoningiz va tugʻilgan yilingizni soʻramaymiz.+Ism — faqat oʻzingiz/, /Ism va tugʻilgan kun — ularni oʻchirmaguningizcha/],
    ["de", /^Ihren Namen, falls Sie ihn.+Mitarbeitenden dieses Betriebs sehen ihn.+löschen oder ändern/, /^Wir fragen nicht nach Ihrer Telefonnummer oder Ihrem Geburtsjahr.+Ihren Namen nur, wenn/, /Ihren Namen und Ihren Geburtstag: bis Sie sie löschen/],
  ] as const)("the %s policy explains the name: who sees it, how to delete it, that it is optional", async (locale, stored, notAsked, kept) => {
    renderApp({ route: "/p", locale, routes: [{ path: "/p", element: <PolicyPage details={filled} /> }] });
    expect(await screen.findByText(stored)).toBeTruthy();
    expect(screen.getByText(notAsked)).toBeTruthy();
    expect(screen.getByText(kept)).toBeTruthy();
  });

  it.each([
    ["ru", /^Копию ваших карт на вашем устройстве.+уровень.+суммой покупок.+Имени, дня рождения и истории покупок в ней нет/],
    ["en", /^A copy of your cards on your device.+level.+total of purchases.+no name, birthday or purchase history/],
    ["kk", /құрылғыңыздағы карталарыңыздың көшірмесі.+деңгей.+сомасы.+туған күніңіз және сатып алу тарихы жоқ/],
    ["uz", /qurilmangizdagi kartalaringiz nusxasi.+daraja.+summasi.+xaridlar tarixi yoʻq/],
    ["de", /^Eine Kopie Ihrer Karten auf Ihrem Gerät.+Stufe.+Summe der Einkäufe.+sind nicht enthalten/],
  ] as const)("the %s policy explains the copy kept on the device", async (locale, line) => {
    renderApp({ route: "/p", locale, routes: [{ path: "/p", element: <PolicyPage details={filled} /> }] });
    expect(await screen.findByText(line)).toBeTruthy();
  });

  it.each([
    ["ru", "Партнёры заведений", /Партнёр не узнаёт о вас ничего/, /отдельная карта/],
    ["en", "Partners of businesses", /The partner learns nothing about you/, /a separate card/],
    ["kk", "Мекемелердің серіктестері", /Серіктес сіз туралы ештеңе білмейді/, /бөлек карта/],
    ["uz", "Muassasalarning hamkorlari", /Hamkor siz haqingizda hech narsa bilmaydi/, /alohida karta/],
    ["de", "Partner der Betriebe", /Der Partner erfährt nichts über Sie/, /eine eigene Karte/],
  ] as const)("the %s policy explains partner offers", async (locale, heading, nothing, separate) => {
    renderApp({ route: "/p", locale, routes: [{ path: "/p", element: <PolicyPage details={filled} /> }] });
    const title = await screen.findByRole("heading", { name: heading });
    expect(title.id).toBe("partners");
    expect(screen.getByText(nothing)).toBeTruthy();
    expect(screen.getByText(separate)).toBeTruthy();
  });

  it.each([
    ["ru", "Карты в Wallet", /хранит её за пределами России/, /аннулируются/],
    ["en", "Wallet cards", /stores it outside Russia/, /are voided/],
    ["kk", "Wallet-тағы карталар", /Ресейден тыс сақтайды/, /жарамсыз болады/],
    ["uz", "Wallet’dagi kartalar", /Rossiyadan tashqarida saqlaydi/, /bekor qilinadi/],
    ["de", "Karten in Wallet", /außerhalb Russlands/, /werden Ihre Karten in Wallet ungültig/],
  ] as const)("the %s policy explains Wallet cards", async (locale, heading, abroad, voided) => {
    renderApp({ route: "/p", locale, routes: [{ path: "/p", element: <PolicyPage details={filled} /> }] });
    const title = await screen.findByRole("heading", { name: heading });
    expect(title.id).toBe("wallet");
    expect(screen.getByText(abroad)).toBeTruthy();
    expect(screen.getByText(voided)).toBeTruthy();
  });

  it("scrolls to the section named in the address", async () => {
    const scrolled: string[] = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this.id);
    };
    try {
      renderApp({ route: "/privacy#partners" });
      await screen.findByRole("heading", { name: "Partners of businesses" });
      await waitFor(() => expect(scrolled).toContain("partners"));
    } finally {
      Element.prototype.scrollIntoView = original;
    }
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

import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { business, card, cardsState, customer, docsProgram, fakeServer, pointsProgram, renderApp, sseResponse, stubCamera } from "../../test-utils.tsx";
import { localDate } from "./promo.ts";

describe("CardPage", () => {
  it("shows the marker and the stamps of the docs program example", async () => {
    renderApp({ route: "/cards/bus_1", cards: cardsState([card()]) });
    expect(await screen.findByRole("heading", { name: "Кофейня A" })).toBeTruthy();
    expect(screen.getByText("🦊 47")).toBeTruthy();
    expect(screen.getByRole("img", { name: /3.*6/ })).toBeTruthy();
  });

  it("shows the Customer's tier from the program levels", async () => {
    const tiers = { basis: "visits" as const, periodDays: 90, levels: [{ id: "silver", threshold: 5, bonusPercent: 50, attrs: { public: { title: "Серебро" } } }] };
    const tiered = card({ programs: [{ ...docsProgram, tiers }], customer: customer({ tiers: { prg_1: { level: null, value: 3, next: { level: "silver", threshold: 5 } } } }) });
    renderApp({ route: "/cards/bus_1", cards: cardsState([tiered]) });
    expect(await screen.findByText("2 more visits to “Серебро”")).toBeTruthy();
  });

  it("shows the happy hours of the program on its card", async () => {
    const happyHours = { windows: [{ days: [1, 2, 3, 4, 5, 6, 7], from: "00:00", to: "24:00", bonusPercent: 100 }], timeZone: "Europe/Moscow" };
    renderApp({ route: "/cards/bus_1", cards: cardsState([card({ programs: [{ ...docsProgram, happyHours }] })]) });
    expect(await screen.findByText("Happy hours now: +100% until 24:00")).toBeTruthy();
    expect(screen.getByText("Every day 00:00–24:00 · +100%")).toBeTruthy();
  });

  it("places the birthday gift after the programs, before the push panel", async () => {
    const programs = [{ ...docsProgram, birthday: { windowDays: 7, counter: "stamps", amount: 2 } }];
    const { container } = renderApp({ route: "/cards/bus_1", cards: cardsState([card({ programs, customer: customer({ birthdayBonus: { prg_1: "available" } }) })]) });
    const birthday = await screen.findByRole("region", { name: "Birthday" });
    const program = container.querySelector(".ncf-stamps");
    const hint = screen.getByText("To get a reward, turn on notifications.");
    expect(program && program.compareDocumentPosition(birthday) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(birthday.compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows the push hint until the Customer is push-ready", async () => {
    const { unmount } = renderApp({ route: "/cards/bus_1", cards: cardsState([card()]) });
    expect(await screen.findByText("To get a reward, turn on notifications.")).toBeTruthy();
    unmount();
    renderApp({ route: "/cards/bus_1", cards: cardsState([card({ customer: customer({ pushReady: true }) })]) });
    await screen.findByRole("heading", { name: "Кофейня A" });
    expect(screen.queryByText("To get a reward, turn on notifications.")).toBeNull();
  });

  it("applies a valid brand color only, and only with branding", async () => {
    const plain = card({ business: { ...business, attrs: { public: { brandColor: "#1D4ED8" } } } });
    const first = renderApp({ route: "/cards/bus_1", cards: cardsState([plain]) });
    await screen.findByRole("heading", { name: "Кофейня A" });
    expect((first.container.querySelector(".ncf-card-page") as HTMLElement).style.getPropertyValue("--ncf-color-accent")).toBe("");
    first.unmount();
    const branded = card({ business: { ...business, branding: true, attrs: { public: { brandColor: "#1D4ED8" } } } });
    const { container, unmount } = renderApp({ route: "/cards/bus_1", cards: cardsState([branded]) });
    await screen.findByRole("heading", { name: "Кофейня A" });
    expect((container.querySelector(".ncf-card-page") as HTMLElement).style.getPropertyValue("--ncf-color-accent").toLowerCase()).toBe("#1d4ed8");
    unmount();
    const invalid = card({ business: { ...business, branding: true, attrs: { public: { brandColor: "red" } } } });
    const second = renderApp({ route: "/cards/bus_1", cards: cardsState([invalid]) });
    await screen.findByRole("heading", { name: "Кофейня A" });
    expect((second.container.querySelector(".ncf-card-page") as HTMLElement).style.getPropertyValue("--ncf-color-accent")).toBe("");
  });

  it("loads cards when opened directly and reports an unknown business", async () => {
    const server = fakeServer({ "GET /guest/cards": () => ({ body: { cards: [card()] } }) });
    renderApp({ route: "/cards/bus_x", server });
    expect(await screen.findByText("Card not found. Scan the QR code at the register.")).toBeTruthy();
    expect(server.find("GET /guest/cards")).toHaveLength(1);
  });
});

describe("Guest details button", () => {
  it("comes right after the Guest code and looks like it", async () => {
    renderApp({ route: "/cards/bus_1", cards: cardsState([card()]), locale: "ru" });
    const details = await screen.findByRole("button", { name: "Указать имя" });
    const code = screen.getByRole("button", { name: "Показать мой код" });
    expect(details.className).toBe(code.className);
    expect(code.nextElementSibling).toBe(details);
  });

  it("says «Мои данные» once a name or a birthday is stored", async () => {
    const birthday = { month: 3, day: 16, setAt: "2027-01-10T09:00:00Z", changeableAt: "2028-01-10T09:00:00Z" };
    for (const c of [card({ birthday }), card({ customer: customer({ attrs: { client: { name: "Аня" } } }) })]) {
      const { unmount } = renderApp({ route: "/cards/bus_1", cards: cardsState([c]), locale: "ru" });
      expect(await screen.findByRole("button", { name: "Мои данные" })).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Указать имя" })).toBeNull();
      unmount();
    }
  });
});

describe("Guest code", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the Guest code and refreshes it before it expires", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const expires = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();
    let n = 0;
    const server = fakeServer({
      "GET /guest/code": () => {
        n += 1;
        return { body: { code: `GC${n}`, expiresAt: expires(5 * 60_000) } };
      },
    });
    renderApp({ route: "/cards/bus_1", server, cards: cardsState([card()]) });
    (await screen.findByRole("button", { name: "Show my code" })).click();
    expect(await screen.findByRole("img", { name: "Guest code for the cashier" })).toBeTruthy();
    expect(server.find("GET /guest/code")).toHaveLength(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5 * 60_000 - 9_000);
    });
    expect(server.find("GET /guest/code")).toHaveLength(2);
  });
});

describe("Scan from the card", () => {
  let restoreCamera = () => {};
  afterEach(() => restoreCamera());

  it("offers the scanner right before the Guest code and leads back to the card", async () => {
    restoreCamera = stubCamera(true);
    const { router } = renderApp({ route: "/cards/bus_1", cards: cardsState([card()]) });
    const link = await screen.findByRole("link", { name: "Scan a QR code" });
    expect(link.getAttribute("href")).toBe("/scan");
    expect(link.nextElementSibling).toBe(screen.getByRole("button", { name: "Show my code" }));
    fireEvent.click(link);
    const back = await screen.findByRole("link", { name: "Back to the card" });
    expect(router.state.location.pathname).toBe("/scan");
    expect(back.getAttribute("href")).toBe("/cards/bus_1");
  });

  it("stays on the card right after a Scan", async () => {
    restoreCamera = stubCamera(true);
    const { router, container } = renderApp({ route: "/settings", cards: cardsState([card()]) });
    await act(() => router.navigate("/cards/bus_1", { state: { justScanned: true } }));
    expect(await screen.findByRole("link", { name: "Scan a QR code" })).toBeTruthy();
    expect(container.querySelector(".ncf-card-page__marker--scanned")).toBeTruthy();
  });

  it("is hidden without a camera API; the Guest code stays", async () => {
    restoreCamera = stubCamera(false);
    renderApp({ route: "/cards/bus_1", cards: cardsState([card()]) });
    expect(await screen.findByRole("button", { name: "Show my code" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Scan a QR code" })).toBeNull();
  });
});

describe("Promo banner", () => {
  const promoCard = (pub: Record<string, unknown>) => cardsState([card({ business: { ...business, attrs: { public: pub } } })]);

  it("shows the promo text, as a link when it has one", async () => {
    renderApp({ route: "/cards/bus_1", cards: promoCard({ promoText: "Какао за полцены", promoUrl: "https://example.com/menu" }) });
    const link = await screen.findByRole("link", { name: "Какао за полцены" });
    expect(link.getAttribute("href")).toBe("https://example.com/menu");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("shows plain text without a link and hides an ended promo", async () => {
    const { unmount } = renderApp({ route: "/cards/bus_1", cards: promoCard({ promoText: "Какао за полцены", promoUntil: localDate(new Date()) }) });
    expect(await screen.findByText("Какао за полцены")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Какао за полцены" })).toBeNull();
    unmount();
    renderApp({ route: "/cards/bus_1", cards: promoCard({ promoText: "Какао за полцены", promoUntil: "2020-01-01" }) });
    await screen.findByRole("heading", { name: "Кофейня A" });
    expect(screen.queryByText("Какао за полцены")).toBeNull();
  });
});

describe("Review prompt", () => {
  afterEach(() => {
    localStorage.clear();
  });

  const reviewed = (pub: Record<string, unknown> = { reviewUrl: "https://yandex.ru/maps/org/1" }) => cardsState([card({ business: { ...business, attrs: { public: pub } } })]);
  const accrual = (kind: string) =>
    fakeServer({
      "GET /guest/events": () =>
        sseResponse([{ id: "1", type: "accrual.created", data: { operation: { kind }, balance: 4, customer: customer({ balances: { prg_1: { stamps: 4 } } }) } }]),
    });
  const accrued = () => screen.findByRole("img", { name: /4.*6/ });

  it("asks for a review after an accrual and remembers when it was closed", async () => {
    renderApp({ route: "/cards/bus_1", server: accrual("accrual"), cards: reviewed() });
    const link = await screen.findByRole("link", { name: "Leave a review on Yandex Maps" });
    expect(link.getAttribute("href")).toBe("https://yandex.ru/maps/org/1");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(screen.getByText("Enjoyed it?")).toBeTruthy();
    const before = Date.now();
    await act(async () => screen.getByRole("button", { name: "Close" }).click());
    expect(screen.queryByRole("link", { name: "Leave a review on Yandex Maps" })).toBeNull();
    expect(Number(localStorage.getItem("ncf.review.bus_1"))).toBeGreaterThanOrEqual(before);
  });

  it("remembers a click on the link", async () => {
    renderApp({ route: "/cards/bus_1", server: accrual("accrual"), cards: reviewed({ reviewUrl: "https://example.com/r" }) });
    const link = await screen.findByRole("link", { name: "Leave a review" });
    link.addEventListener("click", (event) => event.preventDefault());
    await act(async () => link.click());
    expect(localStorage.getItem("ncf.review.bus_1")).not.toBeNull();
    expect(screen.queryByRole("link", { name: "Leave a review" })).toBeNull();
  });

  it("does not ask after welcome Stamps", async () => {
    renderApp({ route: "/cards/bus_1", server: accrual("welcome"), cards: reviewed() });
    await accrued();
    expect(screen.queryByText("Enjoyed it?")).toBeNull();
  });

  it("does not ask without a review link", async () => {
    renderApp({ route: "/cards/bus_1", server: accrual("accrual"), cards: reviewed({}) });
    await accrued();
    expect(screen.queryByText("Enjoyed it?")).toBeNull();
  });

  it("does not ask again within 30 days", async () => {
    localStorage.setItem("ncf.review.bus_1", String(Date.now() - 86_400_000));
    renderApp({ route: "/cards/bus_1", server: accrual("accrual"), cards: reviewed() });
    await accrued();
    expect(screen.queryByText("Enjoyed it?")).toBeNull();
  });
});

describe("Branding", () => {
  const branded = (extra: Partial<typeof business> = {}) => ({ ...business, branding: true, ...extra });

  afterEach(() => {
    document.getElementById("test-touch-icon")?.remove();
    document.title = "nextcupfree";
  });

  it("shows the service mark without branding, in the guest's language", async () => {
    const { unmount } = renderApp({ route: "/cards/bus_1", cards: cardsState([card()]) });
    expect(await screen.findByText("Powered by nextcupfree")).toBeTruthy();
    unmount();
    renderApp({ route: "/cards/bus_1", cards: cardsState([card()]), locale: "ru" });
    expect(await screen.findByText("Работает на nextcupfree")).toBeTruthy();
  });

  it("hides the service mark and shows the logo with branding", async () => {
    const { container, unmount } = renderApp({ route: "/cards/bus_1", cards: cardsState([card({ business: branded({ logoImageId: "img_logo" }) })]) });
    await screen.findByRole("heading", { name: "Кофейня A" });
    expect(screen.queryByText("Powered by nextcupfree")).toBeNull();
    expect(container.querySelector(".ncf-card-page__logo")?.getAttribute("src")).toBe("/api/v1/images/img_logo");
    unmount();
    // a logo without branding is not shown
    const plain = renderApp({ route: "/cards/bus_1", cards: cardsState([card({ business: { ...business, logoImageId: "img_logo" } })]) });
    await screen.findByRole("heading", { name: "Кофейня A" });
    expect(plain.container.querySelector(".ncf-card-page__logo")).toBeNull();
  });

  it("uses custom stamp images and falls back per slot when one fails", async () => {
    const program = { ...docsProgram, attrs: { public: { assetImages: { stampEmpty: "img_e", stampFilled: "img_f" } } } };
    const { container } = renderApp({ route: "/cards/bus_1", cards: cardsState([card({ business: branded(), programs: [program] })]) });
    await screen.findByRole("heading", { name: "Кофейня A" });
    const sources = () => [...container.querySelectorAll(".ncf-stamps__cell")].map((img) => img.getAttribute("src"));
    expect(sources().filter((src) => src === "/api/v1/images/img_f")).toHaveLength(3);
    expect(sources().filter((src) => src === "/api/v1/images/img_e")).toHaveLength(2);
    const filled = container.querySelector('.ncf-stamps__cell[src="/api/v1/images/img_f"]') as HTMLImageElement;
    act(() => {
      fireEvent.error(filled);
    });
    expect(sources().filter((src) => src === "/api/v1/images/img_f")).toHaveLength(0);
    expect(sources().filter((src) => src === "/api/v1/images/img_e")).toHaveLength(2);
  });

  it("titles the tab with the business and restores it", async () => {
    const { unmount } = renderApp({ route: "/cards/bus_1", cards: cardsState([card()]) });
    await screen.findByRole("heading", { name: "Кофейня A" });
    expect(document.title).toBe("Кофейня A — nextcupfree");
    unmount();
    expect(document.title).toBe("nextcupfree");
    const second = renderApp({ route: "/cards/bus_1", cards: cardsState([card({ business: branded() })]) });
    await screen.findByRole("heading", { name: "Кофейня A" });
    expect(document.title).toBe("Кофейня A");
    second.unmount();
    expect(document.title).toBe("nextcupfree");
  });

  it("swaps the home screen icon to the logo while the card is open", async () => {
    document.head.insertAdjacentHTML("beforeend", '<link rel="apple-touch-icon" id="test-touch-icon" href="/icons/apple-touch-icon.png">');
    const icon = () => document.getElementById("test-touch-icon")?.getAttribute("href");
    const { unmount } = renderApp({ route: "/cards/bus_1", cards: cardsState([card({ business: branded({ logoImageId: "img_logo" }) })]) });
    await screen.findByRole("heading", { name: "Кофейня A" });
    expect(icon()).toBe("/api/v1/images/img_logo");
    unmount();
    expect(icon()).toBe("/icons/apple-touch-icon.png");
    const plain = renderApp({ route: "/cards/bus_1", cards: cardsState([card({ business: { ...business, logoImageId: "img_logo" } })]) });
    await screen.findByRole("heading", { name: "Кофейня A" });
    expect(icon()).toBe("/icons/apple-touch-icon.png");
    plain.unmount();
  });
});

describe("CardPage: points and expiry", () => {
  it("shows a points card with the showcase and the expiry date", async () => {
    const guest = customer({ balances: { prg_1: { points: 200 } }, balanceExpiresAt: { prg_1: { points: "2027-03-08T10:00:00Z" } } });
    renderApp({ route: "/cards/bus_1", cards: cardsState([card({ customer: guest, programs: [pointsProgram] })]) });
    expect(await screen.findByText("200 points")).toBeTruthy();
    expect(screen.getByText("1 point = 1 ₽ off your bill")).toBeTruthy();
    expect(screen.getByText("“Капучино” is yours")).toBeTruthy();
    expect(screen.getByText("Expire on March 8")).toBeTruthy();
  });

  it("shows when the stamps expire", async () => {
    const guest = customer({ balanceExpiresAt: { prg_1: { stamps: "2027-03-08T10:00:00Z" } } });
    renderApp({ route: "/cards/bus_1", cards: cardsState([card({ customer: guest })]), locale: "ru" });
    expect(await screen.findByText("Сгорят 8 марта")).toBeTruthy();
  });
});

describe("CardPage: survey", () => {
  const reward = { programId: "prg_1", counter: "stamps", amount: 2 };
  const survey = { id: "srv_1", title: "Как вам у нас?", showAfterAccrual: false, questions: [{ id: "taste", kind: "rating" as const, text: "Оцените вкус", required: true }] };

  it("shows the pending Survey reward", async () => {
    const { unmount } = renderApp({ route: "/cards/bus_1", cards: cardsState([card({ surveyReward: reward })]) });
    expect(await screen.findByText("With your next purchase: +2 stamps for the survey")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Take the survey" })).toBeNull();
    unmount();
    renderApp({ route: "/cards/bus_1", cards: cardsState([card({ surveyReward: reward })]), locale: "ru" });
    expect(await screen.findByText("При следующей покупке: +2 отметки за опрос")).toBeTruthy();
  });

  it("offers the survey while the card has one", async () => {
    renderApp({ route: "/cards/bus_1", cards: cardsState([card({ survey })]), locale: "ru" });
    expect(await screen.findByRole("button", { name: "Пройти опрос" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens the survey from ?survey=<id> of the card's survey only", async () => {
    const { unmount } = renderApp({ route: "/cards/bus_1?survey=srv_1", cards: cardsState([card({ survey })]) });
    expect(await screen.findByRole("dialog", { name: "Как вам у нас?" })).toBeTruthy();
    unmount();
    renderApp({ route: "/cards/bus_1?survey=srv_old", cards: cardsState([card({ survey })]) });
    await screen.findByRole("button", { name: "Take the survey" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

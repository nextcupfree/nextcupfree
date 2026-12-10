import { act, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { card, cardsState, docsProgram, fakeServer, renderApp } from "../../test-utils.tsx";

const referral = { counter: "stamps", referrerBonus: 2, friendBonus: 1, maxPer30Days: 5 };
const invited = (friendBonus = 1) => cardsState([card({ programs: [{ ...docsProgram, referral: { ...referral, friendBonus } }] })]);
const linkServer = () =>
  fakeServer({ "POST /guest/customers/cus_1/referral-link": () => ({ body: { url: "https://app.example/invite?code=ABCD2345EFGH", code: "ABCD2345EFGH" } }) });

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "share");
  Reflect.deleteProperty(navigator, "clipboard");
});

describe("InviteFriend", () => {
  it("is not shown when no program has referrals", async () => {
    renderApp({ route: "/cards/bus_1", cards: cardsState([card()]) });
    await screen.findByRole("heading", { name: "Кофейня A" });
    expect(screen.queryByRole("button", { name: "Invite a friend" })).toBeNull();
  });

  it("names both bonuses, or only the referrer's when the friend gets none", async () => {
    const { unmount } = renderApp({ route: "/cards/bus_1", cards: invited(), locale: "ru" });
    expect(await screen.findByText("За друга: вам — 2 отметки, другу — 1 отметка после его первой покупки.")).toBeTruthy();
    unmount();
    renderApp({ route: "/cards/bus_1", cards: invited(0) });
    expect(await screen.findByText("For a friend: 2 stamps for you after their first purchase.")).toBeTruthy();
  });

  it("shares the link, fetched once on the first tap", async () => {
    const share = vi.fn(async () => {});
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
    const server = linkServer();
    renderApp({ route: "/cards/bus_1", cards: invited(), server });
    const button = await screen.findByRole("button", { name: "Invite a friend" });
    expect(server.find("POST /guest/customers/cus_1/referral-link")).toHaveLength(0);
    await act(async () => button.click());
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ title: "Кофейня A", url: "https://app.example/invite?code=ABCD2345EFGH" }));
    await act(async () => button.click());
    expect(share).toHaveBeenCalledTimes(2);
    expect(server.find("POST /guest/customers/cus_1/referral-link")).toHaveLength(1);
  });

  it("copies the link when sharing is not available", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    renderApp({ route: "/cards/bus_1", cards: invited(), server: linkServer() });
    await act(async () => (await screen.findByRole("button", { name: "Invite a friend" })).click());
    expect(writeText).toHaveBeenCalledWith("https://app.example/invite?code=ABCD2345EFGH");
    expect(await screen.findByText("Link copied: send it to a friend.")).toBeTruthy();
  });

  it("stays quiet when the guest closes the share sheet", async () => {
    Object.defineProperty(navigator, "share", { value: vi.fn(async () => Promise.reject(new DOMException("closed", "AbortError"))), configurable: true });
    renderApp({ route: "/cards/bus_1", cards: invited(), server: linkServer() });
    await act(async () => (await screen.findByRole("button", { name: "Invite a friend" })).click());
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText("Link copied: send it to a friend.")).toBeNull();
  });

  it("shows an error when the link cannot be made", async () => {
    const server = fakeServer({
      "POST /guest/customers/cus_1/referral-link": () => ({ status: 403, body: { error: { code: "FEATURE_NOT_IN_PLAN", message: "no", details: { feature: "referrals" } } } }),
    });
    renderApp({ route: "/cards/bus_1", cards: invited(), server });
    await act(async () => (await screen.findByRole("button", { name: "Invite a friend" })).click());
    expect(await screen.findByText("Invitations are not available right now.")).toBeTruthy();
  });
});

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Business, Session } from "../../shared/types.ts";
import { business, cashierSession, docsProgram, fakeServer, ownerSession, partner, renderApp, type Handler } from "../../test-utils.tsx";

const bakery = partner({
  myOffer: { text: "Кофе со скидкой 10%", address: "ул. Ленина, 1" },
  theirOffer: { text: "Пекарня через дорогу", address: "ул. Ленина, 5", bonus: { amount: 2, counter: "stamps" } },
  stats: { joined: 5, firstPurchases: 3 },
  sent: 4,
});
const flowers = partner({ id: "prt_2", business: { id: "bus_3", name: "Цветы C", branding: false, logoImageId: "img_other" } });

const inviteUrl = "https://admin.nextcupfree.com/partners/accept?token=ptk_1";

function server(partners = [bakery, flowers], extra: Record<string, Handler> = {}) {
  return fakeServer({
    "GET /entities/partner": () => ({ body: { items: partners } }),
    "GET /entities/program": () => ({ body: { items: [docsProgram()] } }),
    ...extra,
  });
}

function withPlan(plan: Business["plan"]): Session {
  return { ...ownerSession(), business: { ...business, plan } };
}

const freePlan = (max: number): Business["plan"] => ({ ...business.plan, quotas: { ...business.plan.quotas, "partners.max": max } });

afterEach(() => {
  delete (navigator as { clipboard?: unknown }).clipboard;
});

describe("PartnersPage", () => {
  it("lists partnerships with the logo, name, both offers and counters", async () => {
    renderApp({ route: "/partners", session: ownerSession(), server: server() });
    const card = await screen.findByRole("region", { name: "Пекарня B" });
    expect(within(card).getByRole("heading", { name: "Пекарня B" })).toBeTruthy();
    expect(within(card).getByRole("img", { name: "Пекарня B logo" }).getAttribute("src")).toContain("/images/img_logo");
    expect(within(card).getByText("Came from the partner: 5, first purchase: 3")).toBeTruthy();
    expect(within(card).getByText("Your guests who took the partner's card: 4")).toBeTruthy();
    const theirs = within(card).getByRole("region", { name: "Their offer to your guests" });
    expect(within(theirs).getByText("Пекарня через дорогу")).toBeTruthy();
    expect(within(theirs).getByText("ул. Ленина, 5")).toBeTruthy();
    expect(within(theirs).getByText("+2 stamps with the first purchase")).toBeTruthy();
    const mine = within(card).getByRole("region", { name: "Your offer to their guests" });
    expect(within(mine).getByText("Кофе со скидкой 10%")).toBeTruthy();
    expect(within(mine).getByText("ул. Ленина, 1")).toBeTruthy();
    expect(within(mine).getByRole("button", { name: "Edit offer" })).toBeTruthy();

    const other = screen.getByRole("region", { name: "Цветы C" });
    // Without the plan feature `branding` the partner's logo is not shown.
    expect(within(other).queryByRole("img")).toBeNull();
    expect(within(other).getByText("The partner has not written an offer yet.")).toBeTruthy();
    expect(within(other).getByText("No offer: the partner's guests do not see you yet.")).toBeTruthy();
    expect(within(other).getByRole("button", { name: "Write an offer" })).toBeTruthy();
    expect(within(other).getByText("Came from the partner: 0, first purchase: 0")).toBeTruthy();
  });

  it("shows the counters in Russian", async () => {
    renderApp({ route: "/partners", session: ownerSession(), server: server(), locale: "ru" });
    const card = await screen.findByRole("region", { name: "Пекарня B" });
    expect(within(card).getByText("Пришли от партнёра: 5, первая покупка: 3")).toBeTruthy();
    expect(within(card).getByText("Ваших гостей взяли карту партнёра: 4")).toBeTruthy();
    expect(within(card).getByText("+2 отметки с первой покупкой")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Пригласить партнёра" })).toBeTruthy();
  });

  it("shows an empty state", async () => {
    renderApp({ route: "/partners", session: ownerSession(), server: server([]) });
    expect(await screen.findByText(/No partners yet/)).toBeTruthy();
  });

  it("creates an invite link with a copy button and its expiry", async () => {
    const s = server([bakery], { "POST /commands/partnerInvite.create": () => ({ body: { url: inviteUrl, token: "ptk_1", expiresAt: "2026-12-17T09:00:00Z" } }) });
    renderApp({ route: "/partners", session: withPlan(freePlan(2)), server: s });
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await userEvent.click(await screen.findByRole("button", { name: "Invite a partner" }));
    const ready = await screen.findByRole("region", { name: "Link for the partner" });
    expect(s.find("POST /commands/partnerInvite.create")).toHaveLength(1);
    expect(s.find("POST /commands/partnerInvite.create")[0]?.headers.get("Idempotency-Key")).toBeTruthy();
    expect((within(ready).getByLabelText("Partner invite link") as HTMLInputElement).value).toBe(inviteUrl);
    expect(within(ready).getByText(/^Valid until/)).toBeTruthy();
    await userEvent.click(within(ready).getByRole("button", { name: "Copy" }));
    expect(writeText).toHaveBeenCalledWith(inviteUrl);
    expect(await within(ready).findByText("Copied.")).toBeTruthy();
  });

  it("asks to copy by hand when the clipboard fails", async () => {
    const s = server([], { "POST /commands/partnerInvite.create": () => ({ body: { url: inviteUrl, token: "ptk_1", expiresAt: "2026-12-17T09:00:00Z" } }) });
    renderApp({ route: "/partners", session: ownerSession(), server: s });
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async () => Promise.reject(new Error("denied")) }, configurable: true });
    await userEvent.click(await screen.findByRole("button", { name: "Invite a partner" }));
    await userEvent.click(await screen.findByRole("button", { name: "Copy" }));
    expect(await screen.findByText(/select the link and copy it by hand/)).toBeTruthy();
  });

  it("shows the quota and locks the invite at the limit of the free plan", async () => {
    const s = server();
    renderApp({ route: "/partners", session: withPlan(freePlan(2)), server: s });
    expect(await screen.findByText("Partnerships: 2 of 2")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Invite a partner 🔒" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/The free plan allows up to 2 partners/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "About the plan" }).getAttribute("href")).toBe("/plan");
    expect(s.find("POST /commands/partnerInvite.create")).toHaveLength(0);
  });

  it("allows an invite below the limit", async () => {
    renderApp({ route: "/partners", session: withPlan(freePlan(2)), server: server([bakery]) });
    expect(await screen.findByText("Partnerships: 1 of 2")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Invite a partner" }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByText(/The free plan allows/)).toBeNull();
  });

  it("at the limit of a paid plan says so without the plan link", async () => {
    renderApp({ route: "/partners", session: withPlan({ id: "paid", features: [], quotas: { "partners.max": 2 } }), server: server() });
    expect(await screen.findByText("Partnerships: 2 of 2")).toBeTruthy();
    expect(screen.getByText(/The plan limit is reached: 2 partners/)).toBeTruthy();
    expect(screen.queryByRole("link", { name: "About the plan" })).toBeNull();
  });

  it("ends a partnership for both sides after confirmation", async () => {
    const s = server(undefined, { "DELETE /entities/partner/prt_1": () => ({ status: 204 }) });
    renderApp({ route: "/partners", session: ownerSession(), server: s });
    const card = await screen.findByRole("region", { name: "Пекарня B" });
    await userEvent.click(within(card).getByRole("button", { name: "End partnership" }));
    const dialog = await screen.findByRole("dialog", { name: "End the partnership with Пекарня B?" });
    expect(within(dialog).getByText(/ends for both businesses/)).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(s.find("DELETE /entities/partner/prt_1")).toHaveLength(0);

    await userEvent.click(within(card).getByRole("button", { name: "End partnership" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "End partnership" }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Пекарня B" })).toBeNull());
    expect(s.find("DELETE /entities/partner/prt_1")).toHaveLength(1);
    expect(screen.getByRole("region", { name: "Цветы C" })).toBeTruthy();
  });

  it("drops a partnership the partner has already ended", async () => {
    const s = server(undefined, { "DELETE /entities/partner/prt_1": () => ({ status: 404, body: { error: { code: "NOT_FOUND", message: "NOT_FOUND" } } }) });
    renderApp({ route: "/partners", session: ownerSession(), server: s });
    const card = await screen.findByRole("region", { name: "Пекарня B" });
    await userEvent.click(within(card).getByRole("button", { name: "End partnership" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "End partnership" }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Пекарня B" })).toBeNull());
  });

  it("opens the offer form and shows the saved offer", async () => {
    const saved = partner({ id: "prt_2", business: flowers.business, myOffer: { text: "Букет к кофе" } });
    const s = server(undefined, { "PATCH /entities/partner/prt_2": () => ({ body: saved }) });
    renderApp({ route: "/partners", session: ownerSession(), server: s });
    const card = await screen.findByRole("region", { name: "Цветы C" });
    await userEvent.click(within(card).getByRole("button", { name: "Write an offer" }));
    await userEvent.type(within(card).getByLabelText("Offer text"), "Букет к кофе");
    await userEvent.click(within(card).getByRole("button", { name: "Save offer" }));
    const mine = await within(card).findByRole("region", { name: "Your offer to their guests" });
    expect(await within(mine).findByText("Букет к кофе")).toBeTruthy();
    expect(within(card).queryByLabelText("Offer text")).toBeNull();
    expect(s.find("PATCH /entities/partner/prt_2")[0]?.body).toEqual({ myOffer: { text: "Букет к кофе" } });
  });

  it("is for the Owner only", async () => {
    const { router } = renderApp({ route: "/partners", session: cashierSession(), server: fakeServer() });
    await waitFor(() => expect(router.state.location.pathname).toBe("/registers"));
  });
});

import type { Feedback } from "@nextcupfree/sdk";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { cashierSession, customerEntity, fakeServer, filterOf, location, ownerSession, renderApp, type Handler, type ServerCall } from "../../test-utils.tsx";

const newest: Feedback = { id: "fbk_1", customerId: "cus_1", rating: 4, text: "Кофе остыл, но бариста милый", locationId: "loc_1", createdAt: "2026-12-09T10:00:00Z" };
const older: Feedback = { id: "fbk_2", customerId: "cus_2", rating: 5, readAt: "2026-12-08T12:00:00Z", createdAt: "2026-12-08T09:00:00Z" };

const unreadOnly = (call: ServerCall) => JSON.stringify(filterOf(call) ?? []).includes("readAt");

function feedbackServer(extra: Record<string, Handler> = {}, items: Feedback[] = [newest, older]) {
  let list = [...items];
  return fakeServer({
    "GET /entities/feedback": (call) => ({ body: { items: unreadOnly(call) ? list.filter((f) => !f.readAt) : list } }),
    "GET /entities/location": () => ({ body: { items: [location()] } }),
    "GET /entities/customer": () => ({ body: { items: [customerEntity(), customerEntity({ id: "cus_2", marker: "🐻 12" })] } }),
    "PATCH /entities/feedback/fbk_1": () => {
      list = list.map((f) => (f.id === "fbk_1" ? { ...f, readAt: "2026-12-10T09:00:00Z" } : f));
      return { body: list.find((f) => f.id === "fbk_1") };
    },
    "DELETE /entities/feedback/fbk_1": () => {
      list = list.filter((f) => f.id !== "fbk_1");
      return { status: 204 };
    },
    ...extra,
  });
}

const items = () => screen.getAllByRole("article");
const listCalls = (server: ReturnType<typeof feedbackServer>) => server.find("GET /entities/feedback").filter((c) => !unreadOnly(c));
const unreadCalls = (server: ReturnType<typeof feedbackServer>) => server.find("GET /entities/feedback").filter(unreadOnly);

async function openPage(server = feedbackServer(), locale: "en" | "ru" = "en") {
  const view = renderApp({ route: "/feedback", session: ownerSession(), server, locale });
  await waitFor(() => expect(items()).toHaveLength(2));
  return view;
}

describe("FeedbackPage", () => {
  it("is for the Owner only", async () => {
    const server = feedbackServer();
    const { router } = renderApp({ route: "/feedback", session: cashierSession(), server });
    await waitFor(() => expect(router.state.location.pathname).toBe("/registers"));
    expect(server.find("GET /entities/feedback")).toHaveLength(0);
  });

  it("lists Feedback newest first with stars, text, date, Location and the guest", async () => {
    const server = feedbackServer();
    await openPage(server);
    expect(screen.getByRole("heading", { name: "Feedback" })).toBeTruthy();
    const [first, second] = items();
    expect(within(first!).getByRole("img", { name: "4 of 5" })).toBeTruthy();
    expect(within(first!).getByText("Кофе остыл, но бариста милый")).toBeTruthy();
    expect(within(first!).getByText("Ленина, 1")).toBeTruthy();
    expect(within(first!).getByText("🦊 47")).toBeTruthy();
    expect(first!.querySelector("time")?.getAttribute("dateTime")).toBe("2026-12-09T10:00:00Z");
    expect(within(second!).getByRole("img", { name: "5 of 5" })).toBeTruthy();
    expect(within(second!).getByText("No text")).toBeTruthy();
    expect(within(second!).getByText("🐻 12")).toBeTruthy();
    expect(filterOf(server.find("GET /entities/customer")[0]!)).toEqual([{ field: "id", op: "in", value: ["cus_1", "cus_2"] }]);
  });

  it("shows unread Feedback in bold", async () => {
    await openPage();
    const [first, second] = items();
    expect(first!.className).toContain("ncf-feedback__item--unread");
    expect(within(first!).getByText("New")).toBeTruthy();
    expect(second!.className).not.toContain("ncf-feedback__item--unread");
    expect(within(second!).queryByText("New")).toBeNull();
  });

  it("marks Feedback read once when it is opened and updates the menu badge", async () => {
    const server = feedbackServer();
    await openPage(server);
    const nav = screen.getByRole("navigation", { name: "Main navigation" });
    await waitFor(() => expect(within(within(nav).getByRole("link", { name: /Feedback/ })).getByText("1")).toBeTruthy());
    const toggle = within(items()[0]!).getByRole("button", { name: /🦊 47/ });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    await userEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    await waitFor(() => expect(server.find("PATCH /entities/feedback/fbk_1")).toHaveLength(1));
    expect(server.find("PATCH /entities/feedback/fbk_1")[0]?.body).toEqual({ read: true });
    await waitFor(() => expect(within(items()[0]!).queryByText("New")).toBeNull());
    await waitFor(() => expect(within(within(nav).getByRole("link", { name: /Feedback/ })).queryByText("1")).toBeNull());
    await userEvent.click(toggle);
    await userEvent.click(toggle);
    expect(server.find("PATCH /entities/feedback/fbk_1")).toHaveLength(1);
  });

  it("does not mark read Feedback again", async () => {
    const server = feedbackServer();
    await openPage(server);
    await userEvent.click(within(items()[1]!).getByRole("button", { name: /🐻 12/ }));
    expect(server.calls.filter((c) => c.method === "PATCH")).toHaveLength(0);
  });

  it("deletes Feedback after confirmation", async () => {
    const server = feedbackServer();
    await openPage(server);
    await userEvent.click(within(items()[0]!).getByRole("button", { name: "Delete" }));
    let dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/deleted for good/)).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(server.find("DELETE /entities/feedback/fbk_1")).toHaveLength(0);
    await userEvent.click(within(items()[0]!).getByRole("button", { name: "Delete" }));
    dialog = screen.getByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(items()).toHaveLength(1));
    expect(server.find("DELETE /entities/feedback/fbk_1")).toHaveLength(1);
    expect(screen.queryByText("Кофе остыл, но бариста милый")).toBeNull();
  });

  it("loads more on request", async () => {
    const server = feedbackServer({
      "GET /entities/feedback": (call) => {
        if (unreadOnly(call)) return { body: { items: [] } };
        const cursor = new URLSearchParams(call.search).get("cursor");
        return cursor === "c1" ? { body: { items: [older] } } : { body: { items: [newest], nextCursor: "c1" } };
      },
    });
    renderApp({ route: "/feedback", session: ownerSession(), server });
    await waitFor(() => expect(items()).toHaveLength(1));
    await userEvent.click(screen.getByRole("button", { name: "Show more" }));
    await waitFor(() => expect(items()).toHaveLength(2));
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
    expect(listCalls(server)).toHaveLength(2);
  });

  it("says when there is no Feedback yet", async () => {
    renderApp({ route: "/feedback", session: ownerSession(), server: feedbackServer({}, []) });
    expect(await screen.findByText(/No feedback yet/)).toBeTruthy();
  });

  it("is in Russian for a Russian Owner", async () => {
    const server = feedbackServer();
    await openPage(server, "ru");
    expect(screen.getByRole("heading", { name: "Отзывы" })).toBeTruthy();
    expect(within(items()[0]!).getByRole("img", { name: "4 из 5" })).toBeTruthy();
    expect(within(items()[0]!).getByText("Новый")).toBeTruthy();
    expect(within(items()[1]!).getByText("Без текста")).toBeTruthy();
    expect(unreadCalls(server).length).toBeGreaterThan(0);
  });
});

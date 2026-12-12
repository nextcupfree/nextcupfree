import type { Feedback } from "@nextcupfree/sdk";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { cashier, cashierSession, customerEntity, errorBody, fakeServer, filterOf, location, ownerSession, renderApp, type Handler, type Reply, type ServerCall } from "../../test-utils.tsx";

const newest: Feedback = { id: "fbk_1", customerId: "cus_1", rating: 4, text: "Кофе остыл, но бариста милый", locationId: "loc_1", createdAt: "2026-12-09T10:00:00Z" };
const older: Feedback = { id: "fbk_2", customerId: "cus_2", rating: 5, readAt: "2026-12-08T12:00:00Z", createdAt: "2026-12-08T09:00:00Z" };

/** The menu badge asks with its own limit; the list asks for 50. */
const unreadOnly = (call: ServerCall) => new URLSearchParams(call.search).get("limit") === "100";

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

  describe("a page that arrives after the filter changed", () => {
    const low: Feedback = { ...older, id: "fbk_low", rating: 1 };

    /** The second page of the unfiltered list waits for `answer`; the filtered list has one page or, with `more`, two. */
    function slowServer({ more = false } = {}) {
      let answer!: (reply: Reply) => void;
      const late = new Promise<Reply>((resolve) => {
        answer = resolve;
      });
      const server = feedbackServer({
        "GET /entities/feedback": (call) => {
          if (unreadOnly(call)) return { body: { items: [] } };
          const cursor = new URLSearchParams(call.search).get("cursor");
          if (cursor === "all_2") return late;
          if (cursor === "low_2") return { body: { items: [{ ...low, id: "fbk_low2", rating: 2 }] } };
          return filterOf(call) ? { body: { items: [low], ...(more ? { nextCursor: "low_2" } : {}) } } : { body: { items: [newest], nextCursor: "all_2" } };
        },
      });
      return { server, answer };
    }

    async function changeFilterWhileLoading(server: ReturnType<typeof feedbackServer>) {
      renderApp({ route: "/feedback", session: ownerSession(), server });
      await waitFor(() => expect(items()).toHaveLength(1));
      await userEvent.click(screen.getByRole("button", { name: "Show more" }));
      await userEvent.selectOptions(screen.getByLabelText("Rating"), "low");
      await screen.findByRole("img", { name: "1 of 5" });
    }

    const stars = () => items().map((item) => within(item).getByRole("img").getAttribute("aria-label"));
    const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

    it("is dropped, and the new list keeps its own next page", async () => {
      const { server, answer } = slowServer({ more: true });
      await changeFilterWhileLoading(server);
      const button = screen.getByRole("button", { name: "Show more" }) as HTMLButtonElement;
      expect(button.disabled).toBe(false);
      answer({ body: { items: [older], nextCursor: "all_3" } });
      await settle();
      expect(stars()).toEqual(["1 of 5"]);
      await userEvent.click(button);
      await waitFor(() => expect(stars()).toEqual(["1 of 5", "2 of 5"]));
    });

    it("shows no error of the old list", async () => {
      const { server, answer } = slowServer();
      await changeFilterWhileLoading(server);
      answer({ status: 500, body: errorBody("INTERNAL") });
      await settle();
      expect(stars()).toEqual(["1 of 5"]);
      expect(screen.queryByRole("alert")).toBeNull();
    });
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

  it("filters by the URL, changes it with the fields and resets", async () => {
    const server = feedbackServer({ "GET /entities/staff": () => ({ body: { items: [cashier()] } }) });
    const { router } = renderApp({ route: "/feedback?rating=low&status=wrong", session: ownerSession(), server });
    await waitFor(() => expect(items()).toHaveLength(2));
    expect(filterOf(listCalls(server)[0]!)).toEqual([{ field: "rating", op: "lte", value: 3 }]);
    expect((screen.getByLabelText("Rating") as HTMLSelectElement).value).toBe("low");
    expect((screen.getByLabelText("Status") as HTMLSelectElement).value).toBe("");
    await userEvent.selectOptions(screen.getByLabelText("Cashier"), "Борис");
    await userEvent.selectOptions(screen.getByLabelText("Location"), "Ленина, 1");
    await userEvent.selectOptions(screen.getByLabelText("Status"), "Not resolved");
    await userEvent.selectOptions(screen.getByLabelText("Rating"), "All");
    expect(router.state.location.search).toBe("?status=open&location=loc_1&staff=stf_cashier");
    await waitFor(() =>
      expect(filterOf(listCalls(server).at(-1)!)).toEqual([
        { field: "resolvedAt", op: "exists", value: false },
        { field: "locationId", op: "eq", value: "loc_1" },
        { field: "staffId", op: "eq", value: "stf_cashier" },
      ]),
    );
    await userEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(router.state.location.search).toBe("");
    await waitFor(() => expect(filterOf(listCalls(server).at(-1)!)).toBeUndefined());
    expect(screen.queryByRole("button", { name: "Reset" })).toBeNull();
  });

  it("says when nothing matches the filter, and keeps a filter by a deleted Cashier", async () => {
    renderApp({ route: "/feedback?staff=stf_gone", session: ownerSession(), server: feedbackServer({}, []) });
    expect(await screen.findByText("No feedback matches these filters.")).toBeTruthy();
    const field = screen.getByLabelText("Cashier") as HTMLSelectElement;
    expect(field.selectedOptions[0]?.textContent).toBe("Deleted");
  });

  it("shows the reasons and the Cashier", async () => {
    const rated: Feedback[] = [{ ...newest, reasons: ["service", "price"], staffId: "stf_cashier" }, { ...older, staffId: "stf_gone" }];
    await openPage(feedbackServer({ "GET /entities/staff": () => ({ body: { items: [cashier()] } }) }, rated));
    const reasons = within(items()[0]!).getByRole("list", { name: "Reasons" });
    expect(within(reasons).getAllByRole("listitem").map((i) => i.textContent)).toEqual(["Service", "Price"]);
    expect(await within(items()[0]!).findByText("Served by: Борис")).toBeTruthy();
    expect(within(items()[1]!).getByText("Served by: Deleted")).toBeTruthy();
    expect(within(items()[1]!).queryByRole("list")).toBeNull();
  });

  describe("resolution", () => {
    /** Applies patches as the server does: times are set once, the note is trimmed. */
    const patching = () => {
      let current: Feedback = { ...newest, rating: 2 };
      return feedbackServer(
        {
          "PATCH /entities/feedback/fbk_1": (call) => {
            const body = call.body as { read?: true; resolved?: boolean; note?: string | null };
            const { resolvedAt, note, ...rest } = current;
            const at = "2026-12-10T09:00:00Z";
            const nextResolved = body.resolved === undefined ? resolvedAt : body.resolved ? (resolvedAt ?? at) : undefined;
            const nextNote = body.note === undefined ? note : body.note === null ? undefined : body.note.trim().replace(/ +/g, " ");
            const readAt = current.readAt ?? (body.read || body.resolved ? at : undefined);
            current = { ...rest, ...(readAt ? { readAt } : {}), ...(nextResolved ? { resolvedAt: nextResolved } : {}), ...(nextNote ? { note: nextNote } : {}) };
            return { body: current };
          },
        },
        [current, older],
      );
    };
    const patches = (server: ReturnType<typeof feedbackServer>) => server.find("PATCH /entities/feedback/fbk_1").map((c) => c.body);

    it("resolves and reopens, and asks for the unread count again", async () => {
      const server = patching();
      await openPage(server);
      const before = unreadCalls(server).length;
      await userEvent.click(within(items()[0]!).getByRole("button", { name: "Mark resolved" }));
      expect(await within(items()[0]!).findByText("Resolved")).toBeTruthy();
      expect(within(items()[0]!).queryByText("New")).toBeNull();
      await waitFor(() => expect(unreadCalls(server).length).toBeGreaterThan(before));
      await userEvent.click(within(items()[0]!).getByRole("button", { name: "Reopen" }));
      await waitFor(() => expect(within(items()[0]!).queryByText("Resolved")).toBeNull());
      expect(patches(server)).toEqual([{ resolved: true }, { resolved: false }]);
    });

    it("saves and removes a note, and the field shows what the server stored", async () => {
      const server = patching();
      await openPage(server);
      const first = items()[0]!;
      await userEvent.click(within(first).getByRole("button", { name: /🦊 47/ }));
      const field = within(first).getByLabelText("Note") as HTMLTextAreaElement;
      const save = () => within(first).getByRole("button", { name: "Save note" }) as HTMLButtonElement;
      expect(save().disabled).toBe(true);
      await userEvent.type(field, "  Позвонили   гостю ");
      await userEvent.click(save());
      await waitFor(() => expect(field.value).toBe("Позвонили гостю"));
      expect(save().disabled).toBe(true);
      await userEvent.clear(field);
      expect(field.value).toBe("");
      expect(save().disabled).toBe(true);
      await userEvent.type(field, "Вернули деньги");
      expect(field.value).toBe("Вернули деньги");
      await userEvent.click(save());
      await waitFor(() => expect(patches(server)).toContainEqual({ note: "Вернули деньги" }));
      await userEvent.click(await within(first).findByRole("button", { name: "Remove note" }));
      await waitFor(() => expect(field.value).toBe(""));
      expect(patches(server).at(-1)).toEqual({ note: null });
      expect(within(first).queryByRole("button", { name: "Remove note" })).toBeNull();
    });

    it("keeps the typed note when saving fails", async () => {
      const server = feedbackServer({ "PATCH /entities/feedback/fbk_2": () => ({ status: 400, body: errorBody("VALIDATION_FAILED", { field: "note" }) }) });
      await openPage(server);
      const second = items()[1]!;
      await userEvent.click(within(second).getByRole("button", { name: /🐻 12/ }));
      const field = within(second).getByLabelText("Note") as HTMLTextAreaElement;
      await userEvent.type(field, "Важно");
      await userEvent.click(within(second).getByRole("button", { name: "Save note" }));
      expect(await screen.findByRole("alert")).toBeTruthy();
      expect(field.value).toBe("Важно");
      expect(field.readOnly).toBe(false);
    });
  });

  describe("emails about low ratings", () => {
    const open = async (reply: Handler, overrides: Parameters<typeof ownerSession>[0] = { lowRatingEmails: true }) => {
      const server = feedbackServer({ "PATCH /entities/staff/stf_owner": reply });
      renderApp({ route: "/feedback", session: ownerSession(overrides), server });
      await waitFor(() => expect(items()).toHaveLength(2));
      return server;
    };
    const toggle = () => screen.getByRole("switch", { name: "Email about a low rating" });

    it("are turned off and on for the signed-in Owner", async () => {
      const server = await open(() => ({ body: {} }));
      expect(toggle().getAttribute("aria-checked")).toBe("true");
      expect(screen.getByText(/owner@example.com/)).toBeTruthy();
      await userEvent.click(toggle());
      await waitFor(() => expect(toggle().getAttribute("aria-checked")).toBe("false"));
      expect(server.find("PATCH /entities/staff/stf_owner")[0]?.body).toEqual({ lowRatingEmails: false });
      await userEvent.click(toggle());
      await waitFor(() => expect(toggle().getAttribute("aria-checked")).toBe("true"));
    });

    it("stay as they were when the server refuses", async () => {
      await open(() => ({ status: 500, body: errorBody("INTERNAL") }));
      await userEvent.click(toggle());
      expect(await screen.findByRole("alert")).toBeTruthy();
      expect(toggle().getAttribute("aria-checked")).toBe("true");
    });

    it("are not offered without an address or on an older server", async () => {
      await open(() => ({ body: {} }), {});
      expect(screen.queryByRole("switch")).toBeNull();
    });
  });
});

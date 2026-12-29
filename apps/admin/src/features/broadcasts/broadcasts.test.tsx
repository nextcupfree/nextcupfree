import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { broadcast, cashierSession, docsProgram, errorBody, fakeServer, ownerSession, renderApp, segment, sessionWithFeatures, survey, type Handler } from "../../test-utils.tsx";

/** An Owner whose plan has Broadcasts (and the given features). */
const paid = (extra: string[] = []) => sessionWithFeatures(["broadcasts", ...extra]);

const lapsed = segment({ id: "seg_2", name: "Давно не были", query: { dataset: "customers", filters: [{ field: "lastSeenAt", op: "lt", value: "-60d" }] } });
const draft = broadcast({ url: "https://example.com/menu" });
const queued = broadcast({ id: "brc_2", title: "Акция", status: "queued", recipients: 2, delivered: 0 });
const sent = broadcast({ id: "brc_3", title: "Итоги", status: "sent", recipients: 2, delivered: 1 });

function server(extra: Record<string, Handler> = {}) {
  return fakeServer({
    "GET /entities/segment": () => ({ body: { items: [segment(), lapsed] } }),
    "GET /entities/program": () => ({ body: { items: [docsProgram()] } }),
    "GET /entities/broadcast/brc_1": () => ({ body: draft }),
    "GET /entities/broadcast/brc_2": () => ({ body: queued }),
    "GET /entities/broadcast/brc_3": () => ({ body: sent }),
    "GET /entities/broadcast/brc_9": () => ({ body: broadcast({ id: "brc_9" }) }),
    ...extra,
  });
}

async function type(label: string, value: string) {
  const field = screen.getByLabelText(label);
  await userEvent.clear(field);
  await userEvent.type(field, value);
}

async function openDraft(s: ReturnType<typeof server>, session = paid()) {
  const view = renderApp({ route: "/broadcasts/brc_1", session, server: s });
  await screen.findByRole("form", { name: "Broadcast" });
  return view;
}

async function send() {
  await userEvent.click(screen.getByRole("button", { name: "Send" }));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText(/quiet hours/)).toBeTruthy();
  await userEvent.click(within(dialog).getByRole("button", { name: "Send" }));
}

describe("BroadcastsPage", () => {
  it("lists broadcasts with their status and counts", async () => {
    const s = fakeServer({ "GET /entities/broadcast": () => ({ body: { items: [draft, queued, sent] } }) });
    renderApp({ route: "/broadcasts", session: paid(), server: s });
    expect(await screen.findByRole("link", { name: /Новое меню.*Draft/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Акция.*Queued.*0 of 2 delivered/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Итоги.*Sent.*1 of 2 delivered/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: "New broadcast" }).getAttribute("href")).toBe("/broadcasts/new");
    expect(screen.getByRole("link", { name: "Segments" }).getAttribute("href")).toBe("/segments");
    await userEvent.click(screen.getByRole("button", { name: "Reload" }));
    await waitFor(() => expect(s.find("GET /entities/broadcast").length).toBeGreaterThan(1));
  });

  it("is locked without the plan feature broadcasts, the list stays", async () => {
    const s = fakeServer({ "GET /entities/broadcast": () => ({ body: { items: [draft] } }) });
    renderApp({ route: "/broadcasts", session: ownerSession(), server: s });
    expect(await screen.findByText(/Broadcasts are on the paid plan and in the Trial/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "About the plan" }).getAttribute("href")).toBe("/plan");
    expect(screen.getByRole("link", { name: /Новое меню/ })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "New broadcast" })).toBeNull();
    expect((screen.getByRole("button", { name: "New broadcast 🔒" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("is for the Owner only", async () => {
    const { router } = renderApp({ route: "/broadcasts", session: cashierSession(), server: server() });
    await waitFor(() => expect(router.state.location.pathname).toBe("/registers"));
  });
});

describe("BroadcastEditorPage", () => {
  it("creates a draft to every customer, making the filterless segment once", async () => {
    const s = server({
      "GET /entities/segment": () => ({ body: { items: [lapsed] } }),
      "POST /entities/segment": () => ({ body: segment({ id: "seg_all", name: "All customers" }) }),
      "POST /entities/broadcast": () => ({ body: broadcast({ id: "brc_9" }) }),
    });
    const { router } = renderApp({ route: "/broadcasts/new", session: paid(), server: s });
    await screen.findByRole("form", { name: "New broadcast" });
    expect(screen.getByText("0/64")).toBeTruthy();
    expect(screen.getByText("0/240")).toBeTruthy();
    await type("Title", "Новое меню");
    await type("Text", "Попробуйте какао");
    await type("Link", "https://example.com/menu");
    expect(screen.getByText("10/64")).toBeTruthy();
    expect((screen.getByLabelText("Segment") as HTMLSelectElement).value).toBe("all");
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/broadcasts/brc_9"));
    expect(s.find("POST /entities/segment")[0]?.body).toEqual({ name: "All customers", query: { dataset: "customers" } });
    expect(s.find("POST /entities/broadcast")[0]?.body).toEqual({ title: "Новое меню", body: "Попробуйте какао", url: "https://example.com/menu", segmentId: "seg_all" });
  });

  it("reuses an existing filterless segment for every customer", async () => {
    const s = server({ "POST /entities/broadcast": () => ({ body: broadcast({ id: "brc_9" }) }) });
    renderApp({ route: "/broadcasts/new", session: paid(), server: s });
    await screen.findByRole("form", { name: "New broadcast" });
    await type("Title", "Привет");
    await type("Text", "Текст");
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(s.find("POST /entities/broadcast")).toHaveLength(1));
    expect(s.find("POST /entities/segment")).toHaveLength(0);
    expect(s.find("POST /entities/broadcast")[0]?.body).toMatchObject({ segmentId: "seg_1" });
  });

  it("lets a draft moved to every customer be sent right after saving", async () => {
    const s = server({
      "GET /entities/segment": () => ({ body: { items: [lapsed] } }),
      "GET /entities/broadcast/brc_1": () => ({ body: broadcast({ segmentId: "seg_2" }) }),
      "POST /entities/segment": () => ({ body: segment({ id: "seg_all", name: "All customers" }) }),
      "PATCH /entities/broadcast/brc_1": () => ({ body: broadcast({ segmentId: "seg_all" }) }),
    });
    await openDraft(s);
    await userEvent.selectOptions(screen.getByLabelText("Segment"), "all");
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Saved.");
    expect(s.find("PATCH /entities/broadcast/brc_1")[0]?.body).toMatchObject({ segmentId: "seg_all" });
    expect((screen.getByLabelText("Segment") as HTMLSelectElement).value).toBe("all");
    expect(screen.queryByText("Save the draft before sending.")).toBeNull();
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("makes the every-customer segment once when the first save fails", async () => {
    let attempt = 0;
    const s = server({
      "GET /entities/segment": () => ({ body: { items: [lapsed] } }),
      "GET /entities/broadcast/brc_1": () => ({ body: broadcast({ segmentId: "seg_2" }) }),
      "POST /entities/segment": () => ({ body: segment({ id: "seg_all", name: "All customers" }) }),
      "PATCH /entities/broadcast/brc_1": () =>
        ++attempt === 1 ? { status: 500, body: errorBody("INTERNAL") } : { body: broadcast({ segmentId: "seg_all" }) },
    });
    await openDraft(s);
    await userEvent.selectOptions(screen.getByLabelText("Segment"), "all");
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(s.find("PATCH /entities/broadcast/brc_1")).toHaveLength(1));
    expect(screen.queryByText("Saved.")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Saved.");
    expect(s.find("POST /entities/segment")).toHaveLength(1);
    expect(s.find("PATCH /entities/broadcast/brc_1")[1]?.body).toMatchObject({ segmentId: "seg_all" });
    expect((screen.getByLabelText("Segment") as HTMLSelectElement).value).toBe("all");
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("limits the title to 64 and the text to 240 characters", async () => {
    renderApp({ route: "/broadcasts/new", session: paid(), server: server() });
    await screen.findByRole("form", { name: "New broadcast" });
    await userEvent.type(screen.getByLabelText("Title"), "т".repeat(70));
    await userEvent.type(screen.getByLabelText("Text"), "к".repeat(250));
    expect(screen.getByText("64/64")).toBeTruthy();
    expect(screen.getByText("240/240")).toBeTruthy();
  });

  it("locks the send time on a plan without broadcasts.scheduled", async () => {
    renderApp({ route: "/broadcasts/new", session: paid(), server: server() });
    await screen.findByRole("form", { name: "New broadcast" });
    expect((screen.getByLabelText("Send at 🔒") as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByRole("option", { name: "Давно не были 🔒" })).toBeTruthy();
  });

  it("sends the send time as UTC when the plan has it", async () => {
    const s = server({ "POST /entities/broadcast": () => ({ body: broadcast({ id: "brc_9" }) }) });
    renderApp({ route: "/broadcasts/new", session: sessionWithFeatures(["broadcasts", "broadcasts.scheduled", "broadcasts.segments"]), server: s });
    await screen.findByRole("form", { name: "New broadcast" });
    await type("Title", "Привет");
    await type("Text", "Текст");
    await userEvent.selectOptions(screen.getByLabelText("Segment"), "seg_2");
    const at = screen.getByLabelText("Send at") as HTMLInputElement;
    expect(at.disabled).toBe(false);
    await userEvent.type(at, "2026-12-20T10:00");
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(s.find("POST /entities/broadcast")).toHaveLength(1));
    expect(s.find("POST /entities/broadcast")[0]?.body).toEqual({
      title: "Привет",
      body: "Текст",
      segmentId: "seg_2",
      scheduledAt: new Date("2026-12-20T10:00").toISOString(),
    });
  });

  it("saves changes of a draft and clears its send time", async () => {
    const scheduled = broadcast({ scheduledAt: "2026-12-20T07:00:00Z" });
    const s = server({
      "GET /entities/broadcast/brc_1": () => ({ body: scheduled }),
      "PATCH /entities/broadcast/brc_1": (call) => ({ body: { ...scheduled, ...(call.body as object), scheduledAt: undefined } }),
    });
    await openDraft(s, sessionWithFeatures(["broadcasts", "broadcasts.scheduled"]));
    await type("Title", "Новое меню!");
    await userEvent.clear(screen.getByLabelText("Send at"));
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByText("Saved.")).toBeTruthy();
    expect(s.find("PATCH /entities/broadcast/brc_1")[0]?.body).toEqual({ title: "Новое меню!", body: "Попробуйте какао", segmentId: "seg_1", scheduledAt: null });
  });

  it("removes the link of a saved draft when the field is cleared", async () => {
    const s = server({
      "GET /entities/broadcast/brc_1": () => ({ body: broadcast({ url: "https://example.com/menu", imageUrl: "https://example.com/menu.png" }) }),
      "PATCH /entities/broadcast/brc_1": () => ({ body: broadcast({ imageUrl: "https://example.com/menu.png" }) }),
    });
    await openDraft(s);
    await userEvent.clear(screen.getByLabelText("Link"));
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByText("Saved.")).toBeTruthy();
    const body = s.find("PATCH /entities/broadcast/brc_1")[0]?.body as Record<string, unknown>;
    expect(body).toMatchObject({ url: null, imageUrl: "https://example.com/menu.png" });
    expect((screen.getByLabelText("Link") as HTMLInputElement).value).toBe("");
  });

  it("removes both the link and the image of a saved draft", async () => {
    const s = server({
      "GET /entities/broadcast/brc_1": () => ({ body: broadcast({ url: "https://example.com/menu", imageUrl: "https://example.com/menu.png" }) }),
      "PATCH /entities/broadcast/brc_1": () => ({ body: broadcast() }),
    });
    await openDraft(s);
    await userEvent.clear(screen.getByLabelText("Link"));
    await userEvent.clear(screen.getByLabelText("Image link"));
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Saved.");
    expect(s.find("PATCH /entities/broadcast/brc_1")[0]?.body).toMatchObject({ url: null, imageUrl: null });
  });

  it("sends no link of a draft that never had one", async () => {
    const s = server({
      "GET /entities/broadcast/brc_1": () => ({ body: broadcast() }),
      "PATCH /entities/broadcast/brc_1": () => ({ body: broadcast({ title: "Осень" }) }),
    });
    await openDraft(s);
    await type("Title", "Осень");
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Saved.");
    const body = s.find("PATCH /entities/broadcast/brc_1")[0]?.body as Record<string, unknown>;
    expect(body).not.toHaveProperty("url");
    expect(body).not.toHaveProperty("imageUrl");
  });

  it("sends a draft with an idempotency key and shows it queued", async () => {
    const s = server({ "POST /commands/broadcast.send": () => ({ body: { broadcast: { ...draft, status: "queued", recipients: 5, delivered: 0 } } }) });
    await openDraft(s);
    await send();
    expect(await screen.findByText("Queued for 5 customers.")).toBeTruthy();
    const call = s.find("POST /commands/broadcast.send")[0];
    expect(call?.body).toEqual({ broadcastId: "brc_1" });
    expect(call?.headers.get("Idempotency-Key")).toBeTruthy();
    expect(screen.queryByRole("form")).toBeNull();
    expect(screen.getByText("Queued")).toBeTruthy();
  });

  it("keeps a draft editable but not sendable without broadcasts", async () => {
    const s = server({ "PATCH /entities/broadcast/brc_1": () => ({ body: { ...draft, title: "Новое" } }) });
    await openDraft(s, ownerSession());
    expect(screen.getByText(/Broadcasts are on the paid plan and in the Trial/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Send 🔒" }) as HTMLButtonElement).disabled).toBe(true);
    await type("Title", "Новое");
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByText("Saved.")).toBeTruthy();
  });

  it("locks sending when the server says the plan has no broadcasts", async () => {
    const s = server({
      "POST /commands/broadcast.send": () => ({ status: 403, body: errorBody("FEATURE_NOT_IN_PLAN", { feature: "broadcasts" }) }),
      "GET /auth/session": () => ({ body: ownerSession() }),
    });
    await openDraft(s);
    await send();
    expect(await screen.findByText("🔒 Not on your plan: broadcasts.")).toBeTruthy();
    await waitFor(() => expect((screen.getByRole("button", { name: "Send 🔒" }) as HTMLButtonElement).disabled).toBe(true));
    expect(s.find("GET /auth/session").length).toBeGreaterThan(0);
  });

  it("repeats a failed send with the same key", async () => {
    let attempt = 0;
    const s = server({
      "POST /commands/broadcast.send": () =>
        ++attempt === 1 ? { status: 500, body: errorBody("INTERNAL") } : { body: { broadcast: { ...draft, status: "queued", recipients: 1, delivered: 0 } } },
    });
    await openDraft(s);
    await send();
    await userEvent.click(await screen.findByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Queued for 1 customer.")).toBeTruthy();
    const [first, second] = s.find("POST /commands/broadcast.send");
    expect(second?.headers.get("Idempotency-Key")).toBe(first?.headers.get("Idempotency-Key"));
  });

  it.each([
    [errorBody("FEATURE_NOT_IN_PLAN", { feature: "broadcasts.segments" }), 403, "🔒 Not on your plan: sending to segments with conditions."],
    [errorBody("FEATURE_NOT_IN_PLAN", { feature: "broadcasts.scheduled" }), 403, "🔒 Not on your plan: scheduled sending."],
    [errorBody("QUOTA_EXCEEDED", { quota: "broadcasts.perCustomerPerYear", limit: 1 }), 422, "Plan limit: 1 broadcast per customer a year. Every customer of the segment has reached it."],
    [errorBody("QUOTA_EXCEEDED", { quota: "broadcasts.perCustomerPerWeek", limit: 2 }), 422, "Plan limit: 2 broadcasts per customer a week. Every customer of the segment has reached it."],
    [errorBody("VALIDATION_FAILED", { field: "segmentId" }), 400, "No customer in this segment can receive broadcasts yet."],
    [errorBody("FEATURE_NOT_IN_PLAN", { feature: "surveys" }), 403, "🔒 Not on your plan: survey invitations."],
    [errorBody("VALIDATION_FAILED", { field: "surveyId", reason: "notActive" }), 400, "The survey is not active: start it or choose another one."],
  ])("explains a refused send (%#)", async (body, status, text) => {
    const s = server({ "POST /commands/broadcast.send": () => ({ status, body }) });
    await openDraft(s);
    await send();
    expect(await screen.findByText(text)).toBeTruthy();
    expect(screen.getByRole("form", { name: "Broadcast" })).toBeTruthy();
  });

  it("cancels a queued broadcast with the status alone", async () => {
    const s = server({ "PATCH /entities/broadcast/brc_2": () => ({ body: { ...queued, status: "cancelled" } }) });
    renderApp({ route: "/broadcasts/brc_2", session: paid(), server: s });
    expect(await screen.findByText("Queued")).toBeTruthy();
    expect(screen.queryByRole("form")).toBeNull();
    expect(screen.getByText("0 of 2 delivered")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Cancel broadcast" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel broadcast" }));
    expect(await screen.findByText("Cancelled")).toBeTruthy();
    expect(s.find("PATCH /entities/broadcast/brc_2")[0]?.body).toEqual({ status: "cancelled" });
  });

  it("shows a sent broadcast read-only", async () => {
    renderApp({ route: "/broadcasts/brc_3", session: paid(), server: server() });
    expect(await screen.findByText("Sent")).toBeTruthy();
    expect(screen.getByText("1 of 2 delivered")).toBeTruthy();
    expect(screen.queryByRole("form")).toBeNull();
    expect(screen.queryByRole("button", { name: "Cancel broadcast" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
  });

  it("deletes a draft after confirmation", async () => {
    const s = server({ "DELETE /entities/broadcast/brc_1": () => ({ status: 204 }) });
    const { router } = await openDraft(s);
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/broadcasts"));
    expect(s.find("DELETE /entities/broadcast/brc_1")).toHaveLength(1);
  });
});

describe("Survey invitation", () => {
  const activeSurvey = survey({ status: "active" });
  const withSurveys = () => paid(["surveys"]);

  it("prefills an invitation from the survey page and saves the survey", async () => {
    const s = server({
      "GET /entities/survey": () => ({ body: { items: [survey({ id: "srv_0", title: "Черновик" }), activeSurvey] } }),
      "POST /entities/broadcast": () => ({ body: broadcast({ id: "brc_9", surveyId: "srv_1" }) }),
    });
    renderApp({ route: "/broadcasts/new?survey=srv_1", session: withSurveys(), server: s });
    await screen.findByRole("form", { name: "New broadcast" });
    const select = screen.getByLabelText("Survey") as HTMLSelectElement;
    expect(select.value).toBe("srv_1");
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual(["No survey", "Как вам у нас?"]);
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("Как вам у нас?");
    expect((screen.getByLabelText("Text") as HTMLTextAreaElement).value).toBe("Answer a few questions, it takes a minute.");
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(s.find("POST /entities/broadcast")).toHaveLength(1));
    expect(s.find("POST /entities/broadcast")[0]?.body).toMatchObject({ title: "Как вам у нас?", surveyId: "srv_1" });
  });

  it("removes the survey of a draft", async () => {
    const s = server({
      "GET /entities/survey": () => ({ body: { items: [activeSurvey] } }),
      "GET /entities/broadcast/brc_1": () => ({ body: broadcast({ surveyId: "srv_1" }) }),
      "PATCH /entities/broadcast/brc_1": () => ({ body: broadcast() }),
    });
    await openDraft(s, withSurveys());
    await userEvent.selectOptions(screen.getByLabelText("Survey"), "");
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Saved.");
    expect(s.find("PATCH /entities/broadcast/brc_1")[0]?.body).toMatchObject({ surveyId: null });
  });

  it("offers no survey without the plan feature surveys", async () => {
    const s = server({ "GET /entities/survey": () => ({ body: { items: [activeSurvey] } }) });
    renderApp({ route: "/broadcasts/new?survey=srv_1", session: paid(), server: s });
    await screen.findByRole("form", { name: "New broadcast" });
    expect(screen.queryByLabelText("Survey")).toBeNull();
    expect(s.find("GET /entities/survey")).toHaveLength(0);
  });
});

describe("the bonus of a broadcast", () => {
  const offer = { programId: "prg_1", counter: "stamps", amount: 2, validDays: 5 };
  const patched = (s: ReturnType<typeof server>) => s.find("PATCH /entities/broadcast/brc_1")[0]?.body;

  it("is saved with the draft", async () => {
    const s = server({ "PATCH /entities/broadcast/brc_1": () => ({ body: broadcast({ url: "https://example.com/menu", offer }) }) });
    await openDraft(s);
    await userEvent.click(screen.getByRole("switch", { name: "Add a bonus" }));
    await type("Bonus size", "2");
    await type("Days to use it", "5");
    expect(screen.queryByLabelText("Program of the bonus")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(patched(s)).toMatchObject({ offer }));
    // Nothing left to save: the draft can be sent.
    await waitFor(() => expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(false));
  });

  it("is removed with null", async () => {
    const s = server({
      "GET /entities/broadcast/brc_1": () => ({ body: broadcast({ offer }) }),
      "PATCH /entities/broadcast/brc_1": () => ({ body: broadcast() }),
    });
    await openDraft(s);
    expect((screen.getByLabelText("Bonus size") as HTMLInputElement).value).toBe("2");
    await userEvent.click(screen.getByRole("switch", { name: "Add a bonus" }));
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(patched(s)).toMatchObject({ offer: null }));
  });

  it("is not saved when it is a whole reward", async () => {
    const s = server();
    await openDraft(s);
    await userEvent.click(screen.getByRole("switch", { name: "Add a bonus" }));
    await type("Bonus size", "6");
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByText("Fix the errors in the form.")).toBeTruthy();
    expect(patched(s)).toBeUndefined();
  });

  it("goes to one of several active programs", async () => {
    const tea = docsProgram({ id: "prg_2", attrs: { public: { title: "Чай" } } });
    const s = server({
      "GET /entities/program": () => ({ body: { items: [docsProgram(), tea, docsProgram({ id: "prg_3", active: false })] } }),
      "PATCH /entities/broadcast/brc_1": () => ({ body: draft }),
    });
    await openDraft(s);
    await userEvent.click(screen.getByRole("switch", { name: "Add a bonus" }));
    const select = screen.getByLabelText("Program of the bonus") as HTMLSelectElement;
    expect(select.options).toHaveLength(2);
    await userEvent.selectOptions(select, "Чай");
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(patched(s)).toMatchObject({ offer: { programId: "prg_2", amount: 1 } }));
  });

  it.each([
    ["offer.programId", /The program of the bonus is off/],
    ["offer.amount", /The bonus no longer fits the program/],
  ])("explains a send refused for %s", async (field, text) => {
    const s = server({
      "GET /entities/broadcast/brc_1": () => ({ body: broadcast({ offer }) }),
      "POST /commands/broadcast.send": () => ({ status: 400, body: errorBody("VALIDATION_FAILED", { field }) }),
    });
    await openDraft(s);
    await send();
    expect(await screen.findByText(text)).toBeTruthy();
  });

  it("is shown with a sent broadcast", async () => {
    renderApp({ route: "/broadcasts/brc_3", session: paid(), server: server({ "GET /entities/broadcast/brc_3": () => ({ body: { ...sent, offer } }) }) });
    expect(await screen.findByText(/Bonus \+2 with a purchase, 5 days to use it/)).toBeTruthy();
  });
});

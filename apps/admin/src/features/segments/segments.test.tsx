import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { cashierSession, errorBody, fakeServer, ownerSession, renderApp, segment, sessionWithFeatures, type Handler } from "../../test-utils.tsx";

/** An Owner whose plan has Broadcasts (and the given features). */
const paid = (extra: string[] = []) => sessionWithFeatures(["broadcasts", ...extra]);

const lapsed = segment({ id: "seg_2", name: "Давно не были", query: { dataset: "customers", filters: [{ field: "lastSeenAt", op: "lt", value: "-60d" }] } });
const recent = segment({ id: "seg_3", name: "Недавние", query: { dataset: "customers", filters: [{ field: "lastSeenAt", op: "gte", value: "-30d" }] } });
const custom = segment({ id: "seg_4", name: "Свои", query: { dataset: "customers", filters: [{ field: "pushReady", op: "eq", value: true }] } });

function server(extra: Record<string, Handler> = {}) {
  return fakeServer({
    "GET /entities/segment/seg_1": () => ({ body: segment() }),
    "GET /entities/segment/seg_3": () => ({ body: recent }),
    "GET /entities/segment/seg_4": () => ({ body: custom }),
    ...extra,
  });
}

async function openNew(s = server(), session = paid()) {
  const view = renderApp({ route: "/segments/new", session, server: s });
  await screen.findByRole("form", { name: "New segment" });
  return view;
}

async function type(label: string, value: string) {
  const field = screen.getByLabelText(label);
  await userEvent.clear(field);
  await userEvent.type(field, value);
}

describe("SegmentsPage", () => {
  it("lists Segments with their rule and a lock for conditions not on the plan", async () => {
    const s = fakeServer({ "GET /entities/segment": () => ({ body: { items: [segment(), lapsed, custom] } }) });
    renderApp({ route: "/segments", session: paid(), server: s });
    expect(await screen.findByRole("link", { name: /Все клиенты.*All customers/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Давно не были.*Not visited for 60 days.*🔒/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Свои.*Own conditions/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: "New segment" }).getAttribute("href")).toBe("/segments/new");
    expect(screen.getByRole("link", { name: "All broadcasts" }).getAttribute("href")).toBe("/broadcasts");
  });

  it("drops the lock when the plan has broadcasts.segments", async () => {
    const s = fakeServer({ "GET /entities/segment": () => ({ body: { items: [lapsed] } }) });
    renderApp({ route: "/segments", session: sessionWithFeatures(["broadcasts", "broadcasts.segments"]), server: s });
    const link = await screen.findByRole("link", { name: /Давно не были/ });
    expect(link.textContent).not.toContain("🔒");
  });

  it("is locked without the plan feature broadcasts", async () => {
    const s = fakeServer({ "GET /entities/segment": () => ({ body: { items: [segment()] } }) });
    renderApp({ route: "/segments", session: ownerSession(), server: s });
    expect(await screen.findByText(/Segments pick broadcast recipients: on the paid plan and in the Trial/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "About the plan" }).getAttribute("href")).toBe("/plan");
    expect(screen.queryByRole("link", { name: "New segment" })).toBeNull();
    expect((screen.getByRole("button", { name: "New segment 🔒" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("is for the Owner only", async () => {
    const { router } = renderApp({ route: "/segments", session: cashierSession(), server: server() });
    await waitFor(() => expect(router.state.location.pathname).toBe("/registers"));
  });
});

describe("SegmentEditorPage", () => {
  it("creates a Segment of every Customer without filters", async () => {
    const s = server({ "POST /entities/segment": () => ({ body: segment({ id: "seg_9", name: "Все" }) }), "GET /entities/segment/seg_9": () => ({ body: segment({ id: "seg_9", name: "Все" }) }) });
    const { router } = await openNew(s);
    expect((screen.getByRole("radio", { name: "All customers" }) as HTMLInputElement).checked).toBe(true);
    await type("Name", "Все");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/segments/seg_9"));
    expect(s.find("POST /entities/segment")[0]?.body).toEqual({ name: "Все", query: { dataset: "customers" } });
    expect(await screen.findByText("Saved.")).toBeTruthy();
  });

  it.each([
    ["Visited recently", { field: "lastSeenAt", op: "gte", value: "-14d" }],
    ["Not visited for a while", { field: "lastSeenAt", op: "lt", value: "-14d" }],
    ["New customers", { field: "createdAt", op: "gte", value: "-14d" }],
  ])("saves the preset %s with its days", async (preset, filter) => {
    const s = server({ "POST /entities/segment": () => ({ body: segment({ id: "seg_9" }) }), "GET /entities/segment/seg_9": () => ({ body: segment({ id: "seg_9" }) }) });
    await openNew(s, sessionWithFeatures(["broadcasts", "broadcasts.segments"]));
    await type("Name", "Сегмент");
    await userEvent.click(screen.getByRole("radio", { name: preset }));
    expect((screen.getByLabelText("Days") as HTMLInputElement).value).toBe("30");
    await type("Days", "14");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(s.find("POST /entities/segment")).toHaveLength(1));
    expect(s.find("POST /entities/segment")[0]?.body).toEqual({ name: "Сегмент", query: { dataset: "customers", filters: [filter] } });
  });

  it("marks conditions not on the plan but still saves them", async () => {
    const s = server({ "POST /entities/segment": () => ({ body: segment({ id: "seg_9" }) }), "GET /entities/segment/seg_9": () => ({ body: segment({ id: "seg_9" }) }) });
    await openNew(s);
    expect(screen.getByRole("radio", { name: "Visited recently 🔒" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "All customers" })).toBeTruthy();
    await userEvent.click(screen.getByRole("radio", { name: "Not visited for a while 🔒" }));
    expect(screen.getByText(/Conditions are not on your plan/)).toBeTruthy();
    await type("Name", "Давно");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(s.find("POST /entities/segment")).toHaveLength(1));
  });

  it("asks for a name and a whole number of days", async () => {
    const s = server();
    await openNew(s, sessionWithFeatures(["broadcasts", "broadcasts.segments"]));
    await userEvent.click(screen.getByRole("radio", { name: "Visited recently" }));
    await userEvent.clear(screen.getByLabelText("Days"));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Enter a name.")).toBeTruthy();
    expect(screen.getByText("From 1 to 3650 days.")).toBeTruthy();
    expect(s.find("POST /entities/segment")).toHaveLength(0);
  });

  it("edits a Segment", async () => {
    const s = server({ "PATCH /entities/segment/seg_3": (call) => ({ body: { ...recent, ...(call.body as object) } }) });
    renderApp({ route: "/segments/seg_3", session: sessionWithFeatures(["broadcasts", "broadcasts.segments"]), server: s });
    await screen.findByRole("form", { name: "Segment" });
    expect((screen.getByRole("radio", { name: "Visited recently" }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText("Days") as HTMLInputElement).value).toBe("30");
    await type("Days", "7");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Saved.")).toBeTruthy();
    expect(s.find("PATCH /entities/segment/seg_3")[0]?.body).toEqual({
      name: "Недавние",
      query: { dataset: "customers", filters: [{ field: "lastSeenAt", op: "gte", value: "-7d" }] },
    });
  });

  it("keeps the conditions of a Segment it cannot show and changes only the name", async () => {
    const s = server({ "PATCH /entities/segment/seg_4": (call) => ({ body: { ...custom, ...(call.body as object) } }) });
    renderApp({ route: "/segments/seg_4", session: paid(), server: s });
    await screen.findByRole("form", { name: "Segment" });
    expect(screen.getByText(/Own conditions/)).toBeTruthy();
    expect(screen.queryByRole("radio")).toBeNull();
    await type("Name", "Подписчики");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Saved.")).toBeTruthy();
    expect(s.find("PATCH /entities/segment/seg_4")[0]?.body).toEqual({ name: "Подписчики" });
  });

  it("explains that a Segment used by a broadcast is kept", async () => {
    const s = server({ "DELETE /entities/segment/seg_1": () => ({ status: 400, body: errorBody("VALIDATION_FAILED", { field: "id" }) }) });
    const { router } = renderApp({ route: "/segments/seg_1", session: paid(), server: s });
    await screen.findByRole("form", { name: "Segment" });
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("A broadcast uses this segment, so it cannot be deleted.")).toBeTruthy();
    expect(router.state.location.pathname).toBe("/segments/seg_1");
  });

  it("deletes a Segment", async () => {
    const s = server({ "DELETE /entities/segment/seg_1": () => ({ status: 204 }) });
    const { router } = renderApp({ route: "/segments/seg_1", session: paid(), server: s });
    await screen.findByRole("form", { name: "Segment" });
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/segments"));
    expect(s.find("DELETE /entities/segment/seg_1")).toHaveLength(1);
  });
});

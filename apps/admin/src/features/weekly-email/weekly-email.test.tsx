import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { cashierSession, errorBody, fakeServer, owner, ownerSession, renderApp } from "../../test-utils.tsx";

const operation = "POST /weekly-email/unsubscribe";
const submit = async () => userEvent.click(await screen.findByRole("button", { name: "Unsubscribe" }));

describe("UnsubscribePage", () => {
  it("unsubscribes a signed-out Owner only after the button", async () => {
    const server = fakeServer({ [operation]: () => ({ status: 204 }) });
    renderApp({ route: "/unsubscribe?token=tok_1", session: null, server });
    expect(await screen.findByRole("heading", { name: "Unsubscribe from the weekly summary" })).toBeTruthy();
    expect(server.find(operation)).toHaveLength(0);
    await submit();
    expect(await screen.findByText("Done. You will no longer get the weekly summary.")).toBeTruthy();
    expect(server.find(operation)).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Unsubscribe" })).toBeNull();
  });

  it("explains a link that does not work", async () => {
    renderApp({ route: "/unsubscribe?token=tok_x", session: null, server: fakeServer({ [operation]: () => ({ status: 404, body: errorBody("NOT_FOUND") }) }) });
    await submit();
    expect(await screen.findByText(/This link does not work/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Unsubscribe" })).toBeNull();
  });

  it("explains a missing token without asking the server", async () => {
    const server = fakeServer({});
    renderApp({ route: "/unsubscribe", session: null, server });
    expect(await screen.findByText(/This link does not work/)).toBeTruthy();
    expect(server.find(operation)).toHaveLength(0);
  });

  it("can be tried again after a failure", async () => {
    let fails = true;
    const server = fakeServer({ [operation]: () => (fails ? { status: 403, body: errorBody("FORBIDDEN") } : { status: 204 }) });
    renderApp({ route: "/unsubscribe?token=tok_1", session: null, server });
    await submit();
    expect(await screen.findByRole("alert")).toBeTruthy();
    fails = false;
    await submit();
    expect(await screen.findByText(/^Done\./)).toBeTruthy();
  });
});

describe("WeeklyEmailSwitch", () => {
  const route = "/account";
  const toggle = () => screen.findByRole("switch", { name: /Weekly summary email/ });

  it("saves the Owner's own setting", async () => {
    const server = fakeServer({ "PATCH /entities/staff/stf_owner": () => ({ body: owner({ weeklyEmails: false }) }) });
    renderApp({ route, session: ownerSession({ weeklyEmails: true }), server });
    expect((await toggle()).getAttribute("aria-checked")).toBe("true");
    await userEvent.click(await toggle());
    await waitFor(async () => expect((await toggle()).getAttribute("aria-checked")).toBe("false"));
    expect(server.find("PATCH /entities/staff/stf_owner")[0]?.body).toEqual({ weeklyEmails: false });
  });

  it("keeps the old value when saving fails", async () => {
    const server = fakeServer({ "PATCH /entities/staff/stf_owner": () => ({ status: 403, body: errorBody("FORBIDDEN") }) });
    renderApp({ route, session: ownerSession({ weeklyEmails: true }), server });
    await userEvent.click(await toggle());
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect((await toggle()).getAttribute("aria-checked")).toBe("true");
  });

  it("is not shown to a Cashier", async () => {
    renderApp({ route, session: cashierSession() });
    await screen.findByText("Борис");
    expect(screen.queryByRole("switch")).toBeNull();
  });
});

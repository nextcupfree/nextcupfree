import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { cashierSession, fakeServer, ownerSession, renderApp, sessionWithFeatures, survey } from "../../test-utils.tsx";

const active = survey({ id: "srv_2", title: "Новое меню", status: "active", responses: 12 });
const closed = survey({ id: "srv_3", title: "Летний опрос", status: "closed", responses: 1 });

describe("SurveysPage", () => {
  it("lists surveys with their status and response counts", async () => {
    const s = fakeServer({ "GET /entities/survey": () => ({ body: { items: [active, survey(), closed] } }) });
    renderApp({ route: "/surveys", session: sessionWithFeatures(["surveys"]), server: s });
    expect(await screen.findByRole("link", { name: /Новое меню.*Active.*12 responses/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Как вам у нас\?.*Draft.*0 responses/ }).getAttribute("href")).toBe("/surveys/srv_1");
    expect(screen.getByRole("link", { name: /Летний опрос.*Closed.*1 response(?!s)/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: "New survey" }).getAttribute("href")).toBe("/surveys/new");
  });

  it("shows an empty state", async () => {
    renderApp({ route: "/surveys", session: sessionWithFeatures(["surveys"]), server: fakeServer() });
    expect(await screen.findByText("No surveys yet.")).toBeTruthy();
  });

  it("is locked without the plan feature surveys, the list stays", async () => {
    const s = fakeServer({ "GET /entities/survey": () => ({ body: { items: [closed] } }) });
    renderApp({ route: "/surveys", session: ownerSession(), server: s });
    expect(await screen.findByText(/Surveys are on the paid plan and in the Trial/)).toBeTruthy();
    expect(screen.getByRole("link", { name: /Летний опрос/ })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "New survey" })).toBeNull();
    expect((screen.getByRole("button", { name: "New survey 🔒" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("is for the Owner only", async () => {
    const { router } = renderApp({ route: "/surveys", session: cashierSession(), server: fakeServer() });
    await waitFor(() => expect(router.state.location.pathname).toBe("/registers"));
  });
});

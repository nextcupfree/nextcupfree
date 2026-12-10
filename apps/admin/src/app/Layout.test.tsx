import { screen, waitFor, within } from "@testing-library/react";
import type { RouteObject } from "react-router";
import { describe, expect, it } from "vitest";
import { cashierSession, fakeServer, ownerSession, renderApp } from "../test-utils.tsx";
import { Layout } from "./Layout.tsx";

const routes: RouteObject[] = [{ element: <Layout />, children: [{ path: "registers", element: <h1>registers page</h1> }] }];
const unread = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `fbk_${i}`, customerId: "cus_1", rating: 4, createdAt: "2026-12-09T10:00:00Z" }));

describe("Layout: Feedback in the menu", () => {
  it("shows the Owner the unread count", async () => {
    const server = fakeServer({ "GET /entities/feedback": () => ({ body: { items: unread(3) } }) });
    renderApp({ route: "/registers", routes, session: ownerSession(), server });
    const link = await screen.findByRole("link", { name: /Feedback/ });
    expect(link.getAttribute("href")).toBe("/feedback");
    await waitFor(() => expect(within(link).getByText("3")).toBeTruthy());
  });

  it("caps the count at 99+", async () => {
    const server = fakeServer({ "GET /entities/feedback": () => ({ body: { items: unread(100), nextCursor: "c" } }) });
    renderApp({ route: "/registers", routes, session: ownerSession(), server });
    const link = await screen.findByRole("link", { name: /Feedback/ });
    await waitFor(() => expect(within(link).getByText("99+")).toBeTruthy());
  });

  it("shows no badge without unread Feedback", async () => {
    const server = fakeServer({ "GET /entities/feedback": () => ({ body: { items: [] } }) });
    renderApp({ route: "/registers", routes, session: ownerSession(), server });
    const link = await screen.findByRole("link", { name: /Feedback/ });
    await waitFor(() => expect(server.find("GET /entities/feedback")).toHaveLength(1));
    expect(link.textContent).toBe("Feedback");
  });

  it("is in Russian for a Russian Owner", async () => {
    renderApp({ route: "/registers", routes, session: ownerSession(), server: fakeServer(), locale: "ru" });
    expect(await screen.findByRole("link", { name: /Отзывы/ })).toBeTruthy();
  });

  it("gives a Cashier neither the item nor a request", async () => {
    const server = fakeServer();
    renderApp({ route: "/registers", routes, session: cashierSession(), server });
    await screen.findByRole("heading", { name: "registers page" });
    expect(screen.queryByRole("link", { name: /Feedback/ })).toBeNull();
    expect(server.find("GET /entities/feedback")).toHaveLength(0);
  });
});

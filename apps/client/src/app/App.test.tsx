import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { errorBody, fakeServer, meta, renderApp } from "../test-utils.tsx";

describe("app shell", () => {
  it("renders navigation, footer and the not-found page", async () => {
    renderApp({ route: "/nope" });
    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "My cards" }).getAttribute("href")).toBe("/");
    expect(screen.getByRole("link", { name: "Privacy policy" }).getAttribute("href")).toBe("/privacy");
  });

  it("asks to reload when the server no longer supports this protocol version", async () => {
    const server = fakeServer({ "GET /meta": () => ({ body: { ...meta, supports: ">=0.2.0" } }) });
    renderApp({ route: "/nope", server });
    expect(await screen.findByText("An update is available — please reload the page.")).toBeTruthy();
  });

  it("shows no update banner for a supported server", async () => {
    const server = fakeServer();
    renderApp({ route: "/nope", server });
    await screen.findByRole("heading", { name: "Page not found" });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(server.find("GET /meta")).toHaveLength(1);
    expect(screen.queryByText("An update is available — please reload the page.")).toBeNull();
  });
});

describe("protocol version", () => {
  it("shows the update banner when any request answers PROTOCOL_UNSUPPORTED", async () => {
    const server = fakeServer({ "GET /guest/cards": () => ({ status: 400, body: errorBody("PROTOCOL_UNSUPPORTED") }) });
    renderApp({ route: "/", server });
    expect(await screen.findByRole("button", { name: "Reload" })).toBeTruthy();
  });
});

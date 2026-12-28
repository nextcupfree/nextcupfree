import { screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { renderApp } from "../test-utils.tsx";
import { ErrorBoundary } from "./ErrorBoundary.tsx";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

function open(error: Error) {
  const lazy = () => Promise.reject(error);
  renderApp({ route: "/p", routes: [{ errorElement: <ErrorBoundary />, hydrateFallbackElement: <p />, children: [{ path: "/p", lazy }] }] });
}

it.each(["Failed to fetch dynamically imported module: /assets/x.js", "error loading dynamically imported module", "Importing a module script failed."])(
  "asks to check the connection when a page's code did not load: %s",
  async (message) => {
    open(new TypeError(message));
    expect(await screen.findByRole("heading", { name: "The page did not load" })).toBeTruthy();
    expect(screen.getByText("Check your internet connection and try again.")).toBeTruthy();
  },
);

it("keeps the general text for a crash", async () => {
  open(new Error("boom"));
  expect(await screen.findByRole("heading", { name: "Something went wrong" })).toBeTruthy();
});

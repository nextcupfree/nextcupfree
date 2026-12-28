import { act, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { mountAdminApp } from "./embed.tsx";

afterEach(() => {
  document.body.replaceChildren();
});

it("opens a page with the given connection and language and leaves the address alone", async () => {
  const address = window.location.href;
  const headers: (string | null)[] = [];
  const fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    headers.push(new Headers(init?.headers).get("Accept-Language"));
    return Response.json({ error: { code: "UNAUTHENTICATED", message: "no session" } }, { status: 401 });
  });
  const root = document.body.appendChild(document.createElement("div"));
  act(() => {
    mountAdminApp(root, { fetch, locale: "en", path: "/registers/reg_1" });
  });
  // Nobody is signed in: the guard leads to the sign-in page.
  await screen.findByRole("button", { name: "Email me a sign-in link" });
  expect(new Set(headers)).toEqual(new Set(["en"]));
  expect(window.location.href).toBe(address);
});

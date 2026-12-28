import { act, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { mountGuestApp } from "./embed.tsx";
import { savedCardsKey } from "./shared/saved-cards.ts";
import type { GuestCard } from "./shared/types.ts";
import { card, errorBody, meta } from "./test-utils.tsx";

function answer(url: string, cards: GuestCard[]): Response {
  if (url.endsWith("/meta")) return Response.json(meta);
  if (url.endsWith("/guest/cards")) return Response.json({ cards });
  return Response.json(errorBody("NOT_FOUND"), { status: 404 });
}

afterEach(() => {
  document.body.replaceChildren();
});

it("opens a page with the given connection and language and leaves the address alone", async () => {
  const address = window.location.href;
  const headers: (string | null)[] = [];
  const requests: string[] = [];
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    headers.push(new Headers(init?.headers).get("Accept-Language"));
    requests.push(String(input));
    return answer(String(input), []);
  });
  const root = document.body.appendChild(document.createElement("div"));
  let app!: ReturnType<typeof mountGuestApp>;
  act(() => {
    app = mountGuestApp(root, { fetch, locale: "de", path: "/" });
  });
  await screen.findByRole("link", { name: "Meine Karten" });
  expect(new Set(headers)).toEqual(new Set(["de"]));
  // A tapped Redemption notification leads to its confirmation.
  act(() => app.openNotification({ kind: "redemption.confirm", title: "t", body: "b", redemptionId: "r1", confirmToken: "x" }));
  await vi.waitFor(() => expect(requests.some((url) => url.endsWith("/guest/redemptions/r1/confirm"))).toBe(true));
  expect(window.location.href).toBe(address);
});

it("keeps no cards on the visitor's device", async () => {
  const fetch = vi.fn(async (input: RequestInfo | URL) => answer(String(input), [card()]));
  const root = document.body.appendChild(document.createElement("div"));
  act(() => void mountGuestApp(root, { fetch, locale: "en", path: "/" }));
  await screen.findByText("Кофейня A");
  expect(localStorage.getItem(savedCardsKey)).toBeNull();
});

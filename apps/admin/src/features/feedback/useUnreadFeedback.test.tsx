import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { errorBody, fakeServer, filterOf, ownerSession, renderWithProviders, type Handler } from "../../test-utils.tsx";
import { unreadBadge, useUnreadFeedback } from "./unread.tsx";

function Probe({ enabled = true }: { enabled?: boolean }) {
  const { count, refresh } = useUnreadFeedback(enabled);
  return (
    <>
      <output>{count === undefined ? "none" : String(count)}</output>
      <button type="button" onClick={refresh}>
        refresh
      </button>
    </>
  );
}

const unread = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `fbk_${i}`, customerId: "cus_1", rating: 5, createdAt: "2026-12-09T10:00:00Z" }));

function counting(counts: number[]): { handler: Handler; calls: () => number } {
  let call = 0;
  return {
    handler: () => ({ body: { items: unread(counts[Math.min(call++, counts.length - 1)] ?? 0) } }),
    calls: () => call,
  };
}

function setVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
  document.dispatchEvent(new Event("visibilitychange"));
}

describe("unreadBadge", () => {
  it.each([
    [undefined, undefined],
    [0, undefined],
    [1, "1"],
    [99, "99"],
    [100, "99+"],
  ])("%s → %s", (count, label) => {
    expect(unreadBadge(count)).toBe(label);
  });
});

describe("useUnreadFeedback", () => {
  // Only the poll interval is fake: the DOM waits of Testing Library keep real timers.
  const fakeInterval = () => vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  beforeEach(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("counts unread Feedback with one request", async () => {
    const { handler } = counting([3]);
    const server = fakeServer({ "GET /entities/feedback": handler });
    renderWithProviders(<Probe />, { server, session: ownerSession() });
    expect(await screen.findByText("3")).toBeTruthy();
    const call = server.find("GET /entities/feedback")[0]!;
    expect(filterOf(call)).toEqual([{ field: "readAt", op: "exists", value: false }]);
    expect(new URLSearchParams(call.search).get("limit")).toBe("100");
  });

  it("polls every 60 seconds while the tab is visible", async () => {
    fakeInterval();
    const { handler, calls } = counting([1, 2, 3]);
    renderWithProviders(<Probe />, { server: fakeServer({ "GET /entities/feedback": handler }), session: ownerSession() });
    await screen.findByText("1");
    act(() => vi.advanceTimersByTime(59_000));
    expect(calls()).toBe(1);
    act(() => vi.advanceTimersByTime(1_000));
    expect(await screen.findByText("2")).toBeTruthy();
    act(() => setVisibility("hidden"));
    act(() => vi.advanceTimersByTime(180_000));
    expect(calls()).toBe(2);
    act(() => setVisibility("visible"));
    expect(await screen.findByText("3")).toBeTruthy();
    expect(calls()).toBe(3);
  });

  it("refreshes on window focus and on request", async () => {
    const { handler, calls } = counting([1, 2, 0]);
    renderWithProviders(<Probe />, { server: fakeServer({ "GET /entities/feedback": handler }), session: ownerSession() });
    await screen.findByText("1");
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(await screen.findByText("2")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "refresh" }));
    expect(await screen.findByText("0")).toBeTruthy();
    expect(calls()).toBe(3);
  });

  it("keeps the last count when a refresh fails", async () => {
    let call = 0;
    const server = fakeServer({ "GET /entities/feedback": () => (++call === 1 ? { body: { items: unread(2) } } : { status: 503, body: errorBody("UNAVAILABLE") }) });
    renderWithProviders(<Probe />, { server, session: ownerSession() });
    await screen.findByText("2");
    await userEvent.click(screen.getByRole("button", { name: "refresh" }));
    await waitFor(() => expect(call).toBe(2));
    expect(screen.getByText("2")).toBeTruthy();
  });

  it("asks nothing when disabled", async () => {
    fakeInterval();
    const server = fakeServer();
    renderWithProviders(<Probe enabled={false} />, { server, session: ownerSession() });
    act(() => vi.advanceTimersByTime(120_000));
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    await userEvent.click(screen.getByRole("button", { name: "refresh" }));
    expect(screen.getByText("none")).toBeTruthy();
    expect(server.find("GET /entities/feedback")).toHaveLength(0);
  });
});

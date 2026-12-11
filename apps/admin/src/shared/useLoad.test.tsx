import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useLoad } from "./useLoad.ts";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe("useLoad", () => {
  it("shows loading, never the previous data, when the reset key changes", async () => {
    const second = deferred<string>();
    const loads: Record<string, () => Promise<string>> = { a: () => Promise.resolve("A"), b: () => second.promise };
    const { result, rerender } = renderHook(({ id }) => useLoad(loads[id] as () => Promise<string>, "test", id), { initialProps: { id: "a" } });
    await waitFor(() => expect(result.current.state).toEqual({ status: "ready", data: "A" }));
    rerender({ id: "b" });
    expect(result.current.state).toEqual({ status: "loading" });
    await act(async () => second.resolve("B"));
    expect(result.current.state).toEqual({ status: "ready", data: "B" });
  });

  it("keeps the data while reloading", async () => {
    let n = 0;
    const next = deferred<string>();
    const load = () => (++n === 1 ? Promise.resolve("first") : next.promise);
    const { result } = renderHook(() => useLoad(load, "test", "same"));
    await waitFor(() => expect(result.current.state).toEqual({ status: "ready", data: "first" }));
    act(() => result.current.reload());
    expect(result.current.state).toEqual({ status: "ready", data: "first" });
    await act(async () => next.resolve("second"));
    expect(result.current.state).toEqual({ status: "ready", data: "second" });
  });

  it("keeps the data when only the load function changes (filters)", async () => {
    const later = deferred<string>();
    const { result, rerender } = renderHook(({ load }) => useLoad(load, "test"), { initialProps: { load: () => Promise.resolve("all") } });
    await waitFor(() => expect(result.current.state).toEqual({ status: "ready", data: "all" }));
    rerender({ load: () => later.promise });
    expect(result.current.state).toEqual({ status: "ready", data: "all" });
    await act(async () => later.resolve("filtered"));
    expect(result.current.state).toEqual({ status: "ready", data: "filtered" });
  });
});

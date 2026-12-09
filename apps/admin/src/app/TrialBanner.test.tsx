import { act, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Trial } from "../shared/types.ts";
import { renderWithProviders } from "../test-utils.tsx";
import { TrialBanner } from "./TrialBanner.tsx";

const day = 24 * 60 * 60 * 1000;

let setTrial: (trial: Trial) => void = () => {};

/** The banner under a parent whose Trial changes, like the Layout after a start. */
function Host() {
  const [trial, set] = useState<Trial>({ status: "available" });
  setTrial = set;
  return <TrialBanner trial={trial} />;
}

describe("TrialBanner", () => {
  afterEach(() => vi.useRealTimers());

  it("counts the days from the render time, not from the first render", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const mounted = Date.parse("2026-12-09T12:00:00Z");
    vi.setSystemTime(mounted);
    renderWithProviders(<Host />);
    expect(screen.queryByText(/Trial:/)).toBeNull();

    // The Trial starts 30 seconds later, before the next minute tick.
    const started = mounted + 30_000;
    vi.setSystemTime(started);
    act(() => setTrial({ status: "active", endsAt: new Date(started + 14 * day).toISOString() }));
    expect(screen.getByText(/Trial: 14 days left\./)).toBeTruthy();
  });
});

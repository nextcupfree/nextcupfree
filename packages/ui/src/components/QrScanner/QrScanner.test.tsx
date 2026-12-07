import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithI18n } from "../../test-utils.tsx";
import { QrScanner } from "./QrScanner.tsx";

const originalMediaDevices = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");

function setMediaDevices(value: unknown) {
  Object.defineProperty(navigator, "mediaDevices", { value, configurable: true });
}

function fakeStream() {
  const track = { stop: vi.fn() };
  // happy-dom only accepts real MediaStream instances for `srcObject`.
  const stream = Object.assign(Object.create(MediaStream.prototype) as MediaStream, { getTracks: () => [track] });
  return { track, stream };
}

describe("QrScanner", () => {
  beforeEach(() => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete (globalThis as { BarcodeDetector?: unknown }).BarcodeDetector;
    if (originalMediaDevices) Object.defineProperty(navigator, "mediaDevices", originalMediaDevices);
    else delete (navigator as { mediaDevices?: unknown }).mediaDevices;
  });

  it("reports a denied camera permission", async () => {
    setMediaDevices({ getUserMedia: vi.fn().mockRejectedValue(new DOMException("denied", "NotAllowedError")) });
    const onError = vi.fn();
    renderWithI18n(<QrScanner onResult={vi.fn()} onError={onError} />);
    await waitFor(() => expect(onError).toHaveBeenCalledWith("permission-denied"));
    expect(screen.getByRole("status").textContent).toMatch(/camera access/);
  });

  it("reports a browser without camera support", async () => {
    setMediaDevices(undefined);
    const onError = vi.fn();
    renderWithI18n(<QrScanner onResult={vi.fn()} onError={onError} />);
    await waitFor(() => expect(onError).toHaveBeenCalledWith("unsupported"));
  });

  it("emits a decoded value once and stops the camera on unmount", async () => {
    const { stream, track } = fakeStream();
    setMediaDevices({ getUserMedia: vi.fn().mockResolvedValue(stream) });
    (globalThis as { BarcodeDetector?: unknown }).BarcodeDetector = class {
      detect() {
        return Promise.resolve([{ rawValue: "https://nextcupfree.com/q/ABCD2345" }]);
      }
    };
    const onResult = vi.fn();
    const { unmount } = renderWithI18n(<QrScanner onResult={onResult} />);
    await waitFor(() => expect(onResult).toHaveBeenCalledWith("https://nextcupfree.com/q/ABCD2345"));
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(onResult).toHaveBeenCalledTimes(1);
    unmount();
    expect(track.stop).toHaveBeenCalled();
  });

  it("does not open the camera while paused", () => {
    const getUserMedia = vi.fn();
    setMediaDevices({ getUserMedia });
    renderWithI18n(<QrScanner onResult={vi.fn()} paused />);
    expect(getUserMedia).not.toHaveBeenCalled();
  });
});

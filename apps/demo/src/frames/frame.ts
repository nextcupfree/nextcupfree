// The contract between the demo page and its two same-origin frames: a frame offers `mountDemoApp`,
// the page calls it once the frame has loaded.
import type { Locale } from "@nextcupfree/ui";

export type FrameOptions = { fetch: typeof fetch; locale: Locale; path: string };
/** What the page may ask of a mounted app; the Register page needs nothing. */
export type FrameApp = { openNotification?: (payload: unknown) => void };

declare global {
  interface Window {
    mountDemoApp?: (options: FrameOptions) => FrameApp | void;
  }
}

export function offerApp(mount: (root: Element, options: FrameOptions) => FrameApp | void): void {
  const root = document.getElementById("root");
  if (!root) throw new Error("#root is missing in the frame");
  window.mountDemoApp = (options) => mount(root, options);
}

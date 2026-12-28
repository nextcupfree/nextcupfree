import type { Locale } from "@nextcupfree/ui";
import type { FrameApp } from "../frames/frame.ts";

export type AppFrameProps = {
  title: string;
  /** The frame's page: `/phone.html` or `/register.html`. */
  src: string;
  fetch: typeof fetch;
  locale: Locale;
  path: string;
  onReady?: (app: FrameApp) => void;
};

/** One of the apps in its own window, so it has its own width, language and browser features. */
export function AppFrame({ title, src, fetch, locale, path, onReady }: AppFrameProps) {
  return (
    <iframe
      className="ncf-demo__frame"
      title={title}
      src={src}
      onLoad={(event) => {
        const win = event.currentTarget.contentWindow;
        // Also after a reload inside the frame: the new document needs its app again.
        if (!win?.mountDemoApp) return;
        const app = win.mountDemoApp({ fetch, locale, path });
        if (app) onReady?.(app);
      }}
    />
  );
}

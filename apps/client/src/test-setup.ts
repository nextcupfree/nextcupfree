import { cleanup, configure } from "@testing-library/react";
import { afterEach } from "vitest";

// Full-app tests (router, lazy routes, fake server) wait for the DOM through findBy*/waitFor. The 1 s default
// fails when `pnpm -r test` runs every package's worker pool at once on a busy machine or a small CI runner.
configure({ asyncUtilTimeout: 5_000 });

afterEach(() => {
  cleanup();
  localStorage.clear();
});

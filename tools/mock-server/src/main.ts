// Entry point: `node src/main.ts`. Prints `mock-server listening on <url>` once ready.
import { start } from "./server.ts";
import { loadConfig } from "./platform/config.ts";
import { logger } from "./platform/log.ts";

const log = logger("main");

const running = await start(loadConfig());
console.log(`mock-server listening on ${running.url}`);
log.info("ready", { url: running.url, testSupport: running.app.config.testSupport });

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    log.info("shutting down", { signal });
    void running.close().then(() => process.exit(0));
  });
}

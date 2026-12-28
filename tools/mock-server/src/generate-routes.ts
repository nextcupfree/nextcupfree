// `pnpm generate`: writes the routes of the in-browser mock.
import { writeFileSync } from "node:fs";
import { routesModule } from "./platform/routes-only.ts";
import { loadSpec } from "./platform/spec.ts";

writeFileSync(new URL("./generated/routes.ts", import.meta.url), routesModule(loadSpec()));

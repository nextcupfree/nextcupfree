// The protocol contract read from the `protocol` package. Imported as `#spec`;
// browsers get the routes only (`spec.browser.ts`).
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { parse } from "yaml";
import type { Spec } from "./contract.ts";

export function loadSpec(): Spec {
  const require = createRequire(import.meta.url);
  return parse(readFileSync(require.resolve("@nextcupfree/protocol/openapi.yaml"), "utf8")) as Spec;
}

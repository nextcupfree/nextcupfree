// The browser twins of the `#…` modules (package.json `imports`) offer what the Node ones do.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Contract } from "./contract.ts";
import * as passFiles from "./pass-files.ts";
import * as passFilesBrowser from "./pass-files.browser.ts";
import { routesModule, routesOnly } from "./routes-only.ts";
import * as runtime from "./runtime.ts";
import * as runtimeBrowser from "./runtime.browser.ts";
import * as schemas from "./schemas.ts";
import * as schemasBrowser from "./schemas.browser.ts";
import * as spec from "./spec.ts";
import * as specBrowser from "./spec.browser.ts";
import * as webauthn from "./webauthn.ts";
import * as webauthnBrowser from "./webauthn.browser.ts";

const pairs: [string, object, object][] = [
  ["pass-files", passFiles, passFilesBrowser satisfies typeof passFiles],
  ["runtime", runtime, runtimeBrowser satisfies typeof runtime],
  ["schemas", schemas, schemasBrowser satisfies typeof schemas],
  ["spec", spec, specBrowser satisfies typeof spec],
  ["webauthn", webauthn, webauthnBrowser satisfies typeof webauthn],
];

describe("browser modules", () => {
  it.each(pairs)("%s exports the same names", (_name, node, browser) => {
    expect(Object.keys(browser).sort()).toEqual(Object.keys(node).sort());
  });

  it("the generated routes are up to date (`pnpm --filter @nextcupfree/mock-server generate`)", () => {
    expect(readFileSync(new URL("../generated/routes.ts", import.meta.url), "utf8")).toBe(routesModule(spec.loadSpec()));
  });

  it("route the same operations", () => {
    const shape = (c: Contract) => c.routes.map(({ method, path, operationId, testOnly, readOnly, rawTypes, params }) => ({ method, path, operationId, testOnly, readOnly, rawTypes, params: params.map((p) => [p.in, p.name, p.required]) }));
    expect(shape(new Contract(routesOnly(spec.loadSpec())))).toEqual(shape(Contract.load()));
  });

  it("convert query parameters by type", () => {
    const { param } = schemasBrowser.schemaChecks(spec.loadSpec());
    const convert = (type: string, v: string) => {
      const holder = { v: v as unknown };
      return param({ type })(holder) ? holder.v : "refused";
    };
    expect([convert("integer", "20"), convert("boolean", "true"), convert("boolean", "false"), convert("string", "7"), convert("integer", "x")]).toEqual([20, true, false, "7", "refused"]);
  });

  it("make a VAPID key of the right size", () => {
    expect(Buffer.from(runtimeBrowser.generateVapidPublicKey(), "base64url")).toHaveLength(65);
    expect(Buffer.from(runtime.generateVapidPublicKey(), "base64url")).toHaveLength(65);
  });
});

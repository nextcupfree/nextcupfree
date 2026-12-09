// @vitest-environment node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { describe, expect, it } from "vitest";
import { coreMessages, errorMessageKey } from "./core-messages.ts";

type Spec = { components: { schemas: { ErrorCode: { enum: string[] } } } };

const openapiPath = fileURLToPath(new URL("../../../protocol/openapi/openapi.yaml", import.meta.url));
const errorCodes = (parse(readFileSync(openapiPath, "utf8")) as Spec).components.schemas.ErrorCode.enum;

describe("coreMessages", () => {
  it("reads the protocol error codes", () => {
    expect(errorCodes.length).toBeGreaterThan(0);
  });

  it.each(errorCodes)("has a message for %s in both languages", (code) => {
    const key = errorMessageKey(code);
    expect(key).toBe(`error.${code}`);
    expect(coreMessages.ru[key]).toBeTruthy();
    expect(coreMessages.en[key]).toBeTruthy();
  });

  it("words INSUFFICIENT_BALANCE without a mechanic's units", () => {
    expect(coreMessages.ru["error.INSUFFICIENT_BALANCE"]).toBe("Недостаточно на балансе.");
    expect(coreMessages.en["error.INSUFFICIENT_BALANCE"]).toBe("Not enough on the balance.");
  });

  it("maps unknown codes and non-error keys to a generic message", () => {
    expect(errorMessageKey("SOMETHING_NEW")).toBe("error.UNKNOWN");
    expect(errorMessageKey("title")).toBe("error.UNKNOWN");
    expect(errorMessageKey("NETWORK")).toBe("error.NETWORK");
  });
});

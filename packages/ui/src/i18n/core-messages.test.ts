// @vitest-environment node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { describe, expect, it } from "vitest";
import { coreMessages, errorMessageKey } from "./core-messages.ts";
import { locales } from "./locale.ts";

type Spec = { components: { schemas: { ErrorCode: { enum: string[] } } } };

const openapiPath = fileURLToPath(new URL("../../../protocol/openapi/openapi.yaml", import.meta.url));
const errorCodes = (parse(readFileSync(openapiPath, "utf8")) as Spec).components.schemas.ErrorCode.enum;

describe("coreMessages", () => {
  it("reads the protocol error codes", () => {
    expect(errorCodes.length).toBeGreaterThan(0);
  });

  it.each(errorCodes)("has a message for %s in every language", (code) => {
    const key = errorMessageKey(code);
    expect(key).toBe(`error.${code}`);
    for (const locale of locales) expect(coreMessages[locale][key], locale).toBeTruthy();
  });

  it("has the generic and network messages in every language", () => {
    for (const locale of locales) {
      expect(coreMessages[locale]["error.UNKNOWN"], locale).toBeTruthy();
      expect(coreMessages[locale]["error.NETWORK"], locale).toBeTruthy();
    }
  });

  it("names every language in that language, the same in every UI language", () => {
    const names = { ru: "Русский", en: "English", kk: "Қазақша", uz: "Oʻzbekcha", de: "Deutsch" };
    for (const ui of locales) {
      for (const language of locales) expect(coreMessages[ui][`language.${language}`], `${ui}: ${language}`).toBe(names[language]);
    }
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

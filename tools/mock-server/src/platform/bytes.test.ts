import { describe, expect, it } from "vitest";
import { concatBytes, textFromBase64Url, toBase64Url } from "./bytes.ts";

describe("bytes", () => {
  it("writes the same base64url as Buffer and reads it back", () => {
    for (const text of ["", "1", "50", "Бесплатный кофе ☕", "a?b>c~~"]) {
      expect(toBase64Url(text)).toBe(Buffer.from(text).toString("base64url"));
      expect(textFromBase64Url(toBase64Url(text))).toBe(text);
    }
    expect(toBase64Url(Uint8Array.of(251, 255, 254))).toBe("-__-");
  });

  it("reads a value that is not base64url as empty", () => {
    expect(textFromBase64Url("***")).toBe("");
  });

  it("joins chunks in order", () => {
    expect([...concatBytes([Uint8Array.of(1, 2), new Uint8Array(), Uint8Array.of(3)])]).toEqual([1, 2, 3]);
  });
});

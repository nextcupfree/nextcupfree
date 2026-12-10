import { describe, expect, it } from "vitest";
import { forgetReturnPath, rememberReturnPath, returnPath } from "./return-path.ts";

describe("return path", () => {
  it("remembers an app path for an hour", () => {
    rememberReturnPath("/partners/accept?token=ptk_1", localStorage, 1_000);
    expect(returnPath(localStorage, 1_000 + 60 * 60 * 1000)).toBe("/partners/accept?token=ptk_1");
    expect(returnPath(localStorage, 1_001 + 60 * 60 * 1000)).toBeNull();
  });

  it("is forgotten", () => {
    rememberReturnPath("/partners/accept?token=ptk_1");
    forgetReturnPath();
    expect(returnPath()).toBeNull();
  });

  it("never keeps another site", () => {
    rememberReturnPath("//evil.example/x");
    expect(returnPath()).toBeNull();
    localStorage.setItem("ncf.admin.returnTo", JSON.stringify({ path: "https://evil.example", at: Date.now() }));
    expect(returnPath()).toBeNull();
    localStorage.setItem("ncf.admin.returnTo", "not json");
    expect(returnPath()).toBeNull();
  });
});

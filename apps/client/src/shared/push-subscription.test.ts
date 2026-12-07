import { describe, expect, it } from "vitest";
import { base64UrlToUint8Array, subscriptionInput } from "./push-subscription.ts";

describe("push subscription helpers", () => {
  it("maps PushSubscription.toJSON() to the protocol shape", () => {
    expect(subscriptionInput({ endpoint: "https://push.example/abc", expirationTime: null, keys: { p256dh: "P", auth: "A" } })).toEqual({
      endpoint: "https://push.example/abc",
      expirationTime: null,
      keys: { p256dh: "P", auth: "A" },
    });
  });

  it("rejects a subscription without keys", () => {
    expect(subscriptionInput({ endpoint: "https://push.example/abc" })).toBeNull();
  });

  it("decodes a base64url VAPID key", () => {
    expect(Array.from(base64UrlToUint8Array("AQID_-8"))).toEqual([1, 2, 3, 255, 239]);
  });
});

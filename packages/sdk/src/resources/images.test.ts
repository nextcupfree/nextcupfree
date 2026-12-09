import { describe, expect, it } from "vitest";
import { createClient, ProtocolError } from "../index.ts";
import { fakeFetch, header, json } from "../transport/test-helpers.ts";

const base = "http://s/api/v1";
const image = {
  id: "img_1",
  contentType: "image/png",
  bytes: 3,
  width: 1,
  height: 1,
  url: "/api/v1/images/img_1",
  createdAt: "2026-12-09T10:00:00Z",
};

describe("images", () => {
  it("uploads the raw bytes with their content type and a given Idempotency-Key", async () => {
    const f = fakeFetch([json(200, image)]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    const file = new Blob([new Uint8Array([137, 80, 78])], { type: "image/png" });
    const out = await c.images.upload(file, { idempotencyKey: "upload-key-0001" });
    expect(out).toEqual(image);
    const call = f.calls[0];
    expect(call?.url).toBe(`${base}/images`);
    expect(call?.init.method).toBe("POST");
    expect(call?.init.body).toBe(file);
    expect(header(call, "Content-Type")).toBe("image/png");
    expect(header(call, "Idempotency-Key")).toBe("upload-key-0001");
  });

  it("repeats an upload after a network error with the same body and key", async () => {
    const f = fakeFetch([new TypeError("offline"), json(200, image)]);
    const c = createClient({ baseUrl: base, fetch: f.fetch, retryDelayMs: 0 });
    const file = new Blob([new Uint8Array([1])], { type: "image/webp" });
    await c.images.upload(file);
    expect(f.calls).toHaveLength(2);
    expect(f.calls[1]?.init.body).toBe(file);
    expect(header(f.calls[1], "Idempotency-Key")).toBe(header(f.calls[0], "Idempotency-Key"));
  });

  it("reports refusals with details.reason", async () => {
    const f = fakeFetch([json(400, { error: { code: "VALIDATION_FAILED", message: "image", details: { field: "image", reason: "tooLarge" } } })]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    const err = await c.images.upload(new Blob([], { type: "image/jpeg" })).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProtocolError);
    expect(err).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "image", reason: "tooLarge" } });
  });

  it("builds the URL of an image from the base URL", () => {
    expect(createClient({ baseUrl: base }).images.url("img_1/x")).toBe(`${base}/images/img_1%2Fx`);
    expect(createClient({ baseUrl: "/api/v1/" }).images.url("img_2")).toBe("/api/v1/images/img_2");
  });
});

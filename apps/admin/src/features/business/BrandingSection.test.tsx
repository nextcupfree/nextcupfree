import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Session } from "../../shared/types.ts";
import { business, cashierSession, docsProgram, errorBody, fakeServer, owner, renderWithProviders, type Handler } from "../../test-utils.tsx";
import { BrandingSection } from "./BrandingSection.tsx";

const plan = (features: string[]) => ({ ...business.plan, features, quotas: { ...business.plan.quotas, "images.max": 20 } });
const branded = (extra: Partial<typeof business> = {}): Session => ({ staff: owner(), business: { ...business, plan: plan(["branding"]), ...extra } });
const plain = (extra: Partial<typeof business> = {}): Session => ({ staff: owner(), business: { ...business, plan: plan([]), ...extra } });

const image = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  contentType: "image/png",
  bytes: 2048,
  width: 192,
  height: 192,
  url: `/api/v1/images/${id}`,
  createdAt: "2026-12-09T10:00:00Z",
  ...extra,
});

const png = (name = "logo.png", size = 100) => new File([new Uint8Array(size)], name, { type: "image/png" });

function open(session: Session, handlers: Record<string, Handler> = {}, images = [image("img_old")]) {
  const server = fakeServer({
    "GET /entities/image": () => ({ body: { items: images } }),
    "GET /entities/program": () => ({ body: { items: [docsProgram({ attrs: { public: { title: "Кофе", assetImages: { reward: "img_old" } } } })] } }),
    ...handlers,
  });
  renderWithProviders(<BrandingSection />, { server, session });
  return { server, section: () => screen.getByRole("region", { name: "Branding" }) };
}

describe("BrandingSection", () => {
  it("is locked without the plan feature but keeps the images deletable", async () => {
    const { section } = open(plain());
    expect(await within(section()).findByText(/Available on a paid plan/)).toBeTruthy();
    expect((within(section()).getByLabelText("Upload logo") as HTMLInputElement).disabled).toBe(true);
    expect((within(section()).getByLabelText("Color code") as HTMLInputElement).disabled).toBe(true);
    expect(await within(section()).findByText("192 × 192 px, 2 KB")).toBeTruthy();
    expect((within(section()).getByRole("button", { name: "Delete" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("locks itself when the server says the plan has no branding", async () => {
    const { section } = open(branded(), { "POST /images": () => ({ status: 403, body: errorBody("FEATURE_NOT_IN_PLAN", { feature: "branding" }) }) });
    await userEvent.upload(within(section()).getByLabelText("Upload logo"), png());
    expect(await within(section()).findByText(/Available on a paid plan/)).toBeTruthy();
  });

  it("uploads a logo, sets it and deletes the old one without minding a failed delete", async () => {
    const { server, section } = open(branded({ logoImageId: "img_old" }), {
      "POST /images": () => ({ body: image("img_new") }),
      "PATCH /entities/business/bus_1": () => ({ body: { ...business, plan: plan(["branding"]), logoImageId: "img_new" } }),
      "DELETE /entities/image/img_old": () => ({ status: 500, body: errorBody("INTERNAL") }),
    });
    expect(within(section()).getByRole("img", { name: "Logo" }).getAttribute("src")).toBe("/api/v1/images/img_old");
    await userEvent.upload(within(section()).getByLabelText("Replace logo"), png());
    await waitFor(() => expect(server.find("DELETE /entities/image/img_old")).toHaveLength(1));
    const upload = server.find("POST /images")[0];
    expect(upload?.headers.get("content-type")).toBe("image/png");
    expect(upload?.headers.get("idempotency-key")).toBeTruthy();
    expect(server.find("PATCH /entities/business/bus_1").map((c) => c.body)).toEqual([{ logoImageId: "img_new" }]);
    expect(within(section()).getByRole("img", { name: "Logo" }).getAttribute("src")).toBe("/api/v1/images/img_new");
    expect(within(section()).queryByRole("alert")).toBeNull();
    expect(within(section()).queryByText(/Something went wrong/)).toBeNull();
  });

  it("removes the logo", async () => {
    const { server, section } = open(branded({ logoImageId: "img_old" }), {
      "PATCH /entities/business/bus_1": () => ({ body: { ...business, plan: plan(["branding"]) } }),
      "DELETE /entities/image/img_old": () => ({ status: 204 }),
    });
    await userEvent.click(within(section()).getByRole("button", { name: "Remove logo" }));
    await waitFor(() => expect(server.find("DELETE /entities/image/img_old")).toHaveLength(1));
    expect(server.find("PATCH /entities/business/bus_1").map((c) => c.body)).toEqual([{ logoImageId: null }]);
    expect(within(section()).queryByRole("img", { name: "Logo" })).toBeNull();
  });

  it("checks the brand color and saves it into the public attrs", async () => {
    const { server, section } = open(branded(), { "PATCH /entities/business/bus_1/attrs": () => ({ body: { public: { brandColor: "#1D4ED8" } } }) });
    const code = within(section()).getByLabelText("Color code");
    await userEvent.type(code, "red");
    await userEvent.click(within(section()).getByRole("button", { name: "Save color" }));
    expect(within(section()).getByText("Enter a color like #6B3E26.")).toBeTruthy();
    await userEvent.clear(code);
    await userEvent.type(code, "#FFFF00");
    await userEvent.click(within(section()).getByRole("button", { name: "Save color" }));
    expect(within(section()).getByText("This color is too light: guests will not see it on white.")).toBeTruthy();
    expect(server.find("PATCH /entities/business/bus_1/attrs")).toHaveLength(0);
    await userEvent.clear(code);
    await userEvent.type(code, "#1D4ED8");
    await userEvent.click(within(section()).getByRole("button", { name: "Save color" }));
    await waitFor(() => expect(server.find("PATCH /entities/business/bus_1/attrs").map((c) => c.body)).toEqual([{ scope: "public", patch: { brandColor: "#1D4ED8" } }]));
  });

  it("lists the images with their use and the quota, and deletes after confirmation", async () => {
    const { server, section } = open(branded({ logoImageId: "img_logo" }), { "DELETE /entities/image/img_old": () => ({ status: 204 }) }, [image("img_logo"), image("img_old")]);
    expect(await within(section()).findByText("2 of 20")).toBeTruthy();
    expect(within(section()).getByText("Logo")).toBeTruthy();
    expect(within(section()).getByText("Program: Кофе")).toBeTruthy();
    await userEvent.click(within(section()).getAllByRole("button", { name: "Delete" })[1] as HTMLElement);
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(server.find("DELETE /entities/image/img_old")).toHaveLength(1));
    expect(await within(section()).findByText("1 of 20")).toBeTruthy();
  });

  it.each([
    ["empty", "The file is empty."],
    ["tooLarge", "The file is larger than 256 KB."],
    ["type", "Use a PNG, JPEG or WebP image."],
    ["dimensions", "The image is larger than 1024 × 1024 px."],
  ])("explains the server refusal %s", async (reason, text) => {
    const { section } = open(branded(), { "POST /images": () => ({ status: 400, body: errorBody("VALIDATION_FAILED", { field: "image", reason }) }) });
    await userEvent.upload(within(section()).getByLabelText("Upload logo"), png());
    expect(await within(section()).findByText(text)).toBeTruthy();
  });

  it("refuses a file before uploading it", async () => {
    const { server, section } = open(branded());
    await userEvent.upload(within(section()).getByLabelText("Upload logo"), new File([new Uint8Array(262_145)], "big.png", { type: "image/png" }));
    expect(await within(section()).findByText("The file is larger than 256 KB.")).toBeTruthy();
    expect(server.find("POST /images")).toHaveLength(0);
  });

  it("says when the image quota is used up", async () => {
    const { section } = open(branded(), { "POST /images": () => ({ status: 422, body: errorBody("QUOTA_EXCEEDED", { quota: "images.max", limit: 20 }) }) });
    await userEvent.upload(within(section()).getByLabelText("Upload logo"), png());
    expect(await within(section()).findByText("All 20 images are uploaded. Delete one to upload another.")).toBeTruthy();
  });

  it("retries an upload with the same Idempotency-Key", async () => {
    let n = 0;
    const { server, section } = open(branded(), {
      "POST /images": () => (++n === 1 ? { status: 500, body: errorBody("INTERNAL") } : { body: image("img_new") }),
      "PATCH /entities/business/bus_1": () => ({ body: { ...business, plan: plan(["branding"]), logoImageId: "img_new" } }),
    });
    await userEvent.upload(within(section()).getByLabelText("Upload logo"), png());
    await userEvent.click(await within(section()).findByRole("button", { name: "Retry" }));
    await waitFor(() => expect(server.find("PATCH /entities/business/bus_1")).toHaveLength(1));
    const keys = server.find("POST /images").map((c) => c.headers.get("idempotency-key"));
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it("is not shown to a Cashier", () => {
    renderWithProviders(<BrandingSection />, { session: cashierSession() });
    expect(screen.queryByRole("region", { name: "Branding" })).toBeNull();
  });
});

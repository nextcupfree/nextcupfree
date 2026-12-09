import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Session } from "../../shared/types.ts";
import { business, docsProgram, fakeServer, owner, renderApp, type Handler } from "../../test-utils.tsx";

const session = (features: string[]): Session => ({ staff: owner(), business: { ...business, plan: { ...business.plan, features } } });
const program = docsProgram({ attrs: { public: { assetImages: { stampFilled: "img_f" } } } });
const uploaded = { id: "img_e", contentType: "image/png", bytes: 100, width: 64, height: 64, url: "/api/v1/images/img_e", createdAt: "2026-12-09T10:00:00Z" };

function open(features: string[], handlers: Record<string, Handler> = {}) {
  const server = fakeServer({
    "GET /entities/program/prg_1": () => ({ body: program }),
    "GET /entities/location": () => ({ body: { items: [] } }),
    ...handlers,
  });
  renderApp({ route: "/programs/prg_1", session: session(features), server });
  return server;
}

const block = () => screen.getByRole("group", { name: "Your images" });

describe("Custom program images", () => {
  it("uploads and removes images per slot and saves them with one merge patch", async () => {
    const server = open(["branding"], {
      "POST /images": () => ({ body: uploaded }),
      "PATCH /entities/program/prg_1": () => ({ body: program }),
      "PATCH /entities/program/prg_1/attrs": () => ({ body: { public: { assetImages: { stampEmpty: "img_e" } } } }),
    });
    await screen.findByRole("group", { name: "Your images" });
    expect(within(block()).getByRole("img", { name: "Filled stamp" }).getAttribute("src")).toBe("/api/v1/images/img_f");
    await userEvent.upload(within(block()).getByLabelText("Upload: Empty stamp"), new File([new Uint8Array(100)], "e.png", { type: "image/png" }));
    await waitFor(() => expect(within(block()).getByRole("img", { name: "Empty stamp" }).getAttribute("src")).toBe("/api/v1/images/img_e"));
    await userEvent.click(within(block()).getByRole("button", { name: "Remove: Filled stamp" }));

    const preview = screen.getByRole("region", { name: "What the guest sees" });
    const sources = [...preview.querySelectorAll(".ncf-stamps__cell")].map((img) => img.getAttribute("src"));
    expect(sources).toContain("/api/v1/images/img_e");
    expect(sources).not.toContain("/api/v1/images/img_f");

    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(server.find("PATCH /entities/program/prg_1/attrs").map((c) => c.body)).toEqual([
        { scope: "public", patch: { assetImages: { stampEmpty: "img_e", stampFilled: null } } },
      ]),
    );
  });

  it("is locked without the plan feature", async () => {
    open([]);
    await screen.findByRole("group", { name: "Your images" });
    expect(within(block()).getByText(/Available on a paid plan/)).toBeTruthy();
    expect((within(block()).getByLabelText("Upload: Reward") as HTMLInputElement).disabled).toBe(true);
  });
});

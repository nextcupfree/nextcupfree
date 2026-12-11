// Changing a Broadcast draft (docs/protocol.md «Рассылки»): `null` removes the link, the image,
// the schedule and the survey; an absent field keeps its value.
import { describe, expect, it } from "vitest";
import { App } from "../app.ts";
import { loadConfig } from "../platform/config.ts";
import type { StaffCaller } from "./access.ts";
import { createEntity, getEntity, updateEntity } from "./entities.ts";
import { createStaffSession, createTestBusiness } from "./test-support.ts";

function setup() {
  const app = new App(loadConfig({}));
  const { businessId } = createTestBusiness(app, { plan: { features: ["broadcasts"] } });
  const { staff } = createStaffSession(app, { businessId, role: "owner" }, false);
  const owner: StaffCaller = { staff, business: app.store.businesses.get(businessId)!, viewer: "owner" };
  const segment = createEntity(app, owner, "segment", { name: "Все", query: { dataset: "customers" } }) as { id: string };
  const draft = createEntity(app, owner, "broadcast", {
    title: "Новое меню",
    body: "Заходите попробовать",
    segmentId: segment.id,
    url: "https://example.com/menu",
    imageUrl: "https://example.com/menu.png",
  }) as { id: string };
  const read = () => getEntity(app, owner, "broadcast", draft.id) as Record<string, unknown>;
  const patch = (body: Record<string, unknown>) => updateEntity(app, owner, "broadcast", draft.id, body);
  return { read, patch };
}

describe("Broadcast patch", () => {
  it("keeps the link and the image when the patch does not name them", () => {
    const { read, patch } = setup();
    patch({ title: "Осеннее меню" });
    expect(read()).toMatchObject({ title: "Осеннее меню", url: "https://example.com/menu", imageUrl: "https://example.com/menu.png" });
  });

  it("removes the link with url: null and keeps the image", () => {
    const { read, patch } = setup();
    patch({ url: null });
    expect(read()).not.toHaveProperty("url");
    expect(read()["imageUrl"]).toBe("https://example.com/menu.png");
  });

  it("removes the image with imageUrl: null and sets it again with a string", () => {
    const { read, patch } = setup();
    patch({ imageUrl: null });
    expect(read()).not.toHaveProperty("imageUrl");
    patch({ imageUrl: "https://example.com/new.png" });
    expect(read()["imageUrl"]).toBe("https://example.com/new.png");
  });
});

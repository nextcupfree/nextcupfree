import { describe, expect, it } from "vitest";
import { errorBody, fakeServer, location, owner, register } from "../../test-utils.tsx";
import { categoryLabel, loadNames, nameKindOf, nameKindsOf, type NameLabels } from "./names.ts";

const labels: NameLabels = { none: "—", noLocation: "No location", noCashier: "No cashier", deleted: "Deleted" };

describe("names", () => {
  it("maps id fields to entity kinds", () => {
    expect(nameKindOf("locationId")).toBe("location");
    expect(nameKindOf("registerId")).toBe("register");
    expect(nameKindOf("staffId")).toBe("staff");
    expect(nameKindOf("programId")).toBe("program");
    expect(nameKindOf("kind")).toBeUndefined();
    expect(nameKindOf("customerId")).toBeUndefined();
    expect(nameKindsOf(["locationId", "createdAt", "staffId", "locationId", undefined])).toEqual(["location", "staff"]);
  });

  it("lists each kind once and reuses what the page already has", async () => {
    const s = fakeServer({
      "GET /entities/staff": () => ({ body: { items: [owner(), owner({ id: "stf_2", displayName: "Вера" })] } }),
      "GET /entities/register": () => ({ body: { items: [register()] } }),
    });
    const names = await loadNames(s.client, ["location", "staff", "register"], { location: [location()] });
    expect(s.find("GET /entities/location")).toHaveLength(0);
    expect(s.find("GET /entities/staff")).toHaveLength(1);
    expect(s.find("GET /entities/register")).toHaveLength(1);
    expect(categoryLabel(names, "locationId", "loc_1", labels)).toBe("Ленина, 1");
    expect(categoryLabel(names, "staffId", "stf_2", labels)).toBe("Вера");
    expect(categoryLabel(names, "registerId", "reg_1", labels)).toBe("Касса 1");
  });

  it("labels empty, deleted and unknown values", async () => {
    const s = fakeServer({ "GET /entities/staff": () => ({ status: 500, body: errorBody("INTERNAL") }) });
    const names = await loadNames(s.client, ["location", "staff"], { location: [location()] });
    expect(categoryLabel(names, "locationId", null, labels)).toBe("No location");
    expect(categoryLabel(names, "staffId", null, labels)).toBe("No cashier");
    expect(categoryLabel(names, "registerId", null, labels)).toBe("—");
    expect(categoryLabel(names, "locationId", "loc_gone", labels)).toBe("Deleted");
    // a failed lookup degrades to "—" instead of calling everything deleted
    expect(categoryLabel(names, "staffId", "stf_1", labels)).toBe("—");
    // fields without names are not labeled here
    expect(categoryLabel(names, "kind", "accrual", labels)).toBeUndefined();
  });
});

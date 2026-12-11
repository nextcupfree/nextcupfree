import { describe, expect, it } from "vitest";
import { formatCoordinates, parseCoordinates } from "./coordinates.ts";

describe("parseCoordinates", () => {
  it.each([
    ["55.755864, 37.617698", { lat: 55.755864, lng: 37.617698 }],
    ["55.755864 37.617698", { lat: 55.755864, lng: 37.617698 }],
    ["  55.755864,37.617698  ", { lat: 55.755864, lng: 37.617698 }],
    ["-33.8688, -151.2093", { lat: -33.8688, lng: -151.2093 }],
    ["-90, 180", { lat: -90, lng: 180 }],
  ])("reads %s", (text, want) => {
    expect(parseCoordinates(text)).toEqual(want);
  });

  it("reads an empty field as no coordinates", () => {
    expect(parseCoordinates("   ")).toBeNull();
  });

  it.each(["55.755864", "91, 37", "55, 181", "Москва", "55.7, 37.6, 1", "55,7 37,6", "1e2, 3"])("refuses %s", (text) => {
    expect(parseCoordinates(text)).toBe("invalid");
  });

  it("formats coordinates for the field", () => {
    expect(formatCoordinates({ lat: 55.755864, lng: 37.617698 })).toBe("55.755864, 37.617698");
    expect(formatCoordinates(undefined)).toBe("");
  });
});

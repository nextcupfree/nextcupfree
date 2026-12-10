import { describe, expect, it } from "vitest";
import { formatUnits } from "./units.ts";

const points = { mechanic: "points", counters: { points: {} }, rewards: [] };
const stamps = { mechanic: "stamps", counters: { stamps: {} }, rewards: [] };

describe("formatUnits", () => {
  it.for([
    ["ru", points, 1, "1 балл"],
    ["ru", points, 3, "3 балла"],
    ["ru", points, 25, "25 баллов"],
    ["en", points, 1, "1 point"],
    ["en", points, 25, "25 points"],
    ["ru", stamps, 2, "2 отметки"],
    ["ru", stamps, 5, "5 отметок"],
    ["en", stamps, 1, "1 stamp"],
    ["de", points, 1, "1 Punkt"],
    ["de", points, 25, "25 Punkte"],
    ["de", stamps, 1, "1 Stempel"],
    ["de", stamps, 2, "2 Stempel"],
    ["kk", points, 25, "25 ұпай"],
    ["kk", stamps, 2, "2 белгі"],
    ["uz", points, 25, "25 ball"],
    ["uz", stamps, 2, "2 belgi"],
    ["en", { mechanic: "x", counters: {}, rewards: [] }, 7, "7"],
  ] as const)("%s %s %i → %s", ([locale, program, count, text]) => {
    expect(formatUnits(locale, program, count)).toBe(text);
  });
});

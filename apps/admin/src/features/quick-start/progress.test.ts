import { describe, expect, it } from "vitest";
import { docsProgram, location, register } from "../../test-utils.tsx";
import { quickStartStep, type QuickStartData } from "./progress.ts";

const step = (data: Partial<QuickStartData>) => quickStartStep({ locations: [], registers: [], programs: [], accrued: false, ...data });
const missing = (data: Partial<QuickStartData>) => {
  const result = step(data);
  return result.step === "setup" ? result.missing : result.step;
};

describe("quickStartStep", () => {
  it("asks for everything in a new Business", () => {
    expect(missing({})).toEqual({ location: true, register: true, program: true });
  });

  it("asks only for what is missing", () => {
    expect(missing({ locations: [location()] })).toEqual({ location: false, register: true, program: true });
    expect(missing({ locations: [location()], registers: [register()] })).toEqual({ location: false, register: false, program: true });
    expect(missing({ locations: [location()], programs: [docsProgram()] })).toEqual({ location: false, register: true, program: false });
  });

  it("does not count an inactive Program or one of another Location", () => {
    const place = { locations: [location()], registers: [register()] };
    expect(missing({ ...place, programs: [docsProgram({ active: false })] })).toMatchObject({ program: true });
    expect(missing({ ...place, programs: [docsProgram({ locationIds: ["loc_2"] })] })).toMatchObject({ program: true });
  });

  it("goes to the test Scan at the first Register with a working Program", () => {
    const result = step({
      locations: [location(), location({ id: "loc_2" })],
      registers: [register(), register({ id: "reg_2", locationId: "loc_2" })],
      programs: [docsProgram({ locationIds: ["loc_2"] })],
    });
    expect(result).toMatchObject({ step: "scan", register: { id: "reg_2" }, program: { id: "prg_1" } });
  });

  it("is done after the first Accrual", () => {
    expect(step({ locations: [location()], registers: [register()], programs: [docsProgram()], accrued: true }).step).toBe("done");
  });
});

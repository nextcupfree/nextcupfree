import { resolveMechanic, type ProgramLike } from "@nextcupfree/mechanics";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test-utils.tsx";
import { referralField, referralForm, toReferral, type ReferralForm } from "./referral.ts";
import { ReferralSection } from "./ReferralSection.tsx";

const stamps = resolveMechanic("stamps");
/** Stamps: welcome 1, the cheapest reward costs 6. */
const program: ProgramLike = stamps.toProgramConfig(stamps.defaultConfig);
const twoCounters: ProgramLike = {
  mechanic: "points",
  counters: { points: { earn: { basisPoints: 500 } }, visits: {} },
  rewards: [{ id: "r1", counter: "points", cost: 150 }],
};

function Echo({ onChange = () => {}, initial = referralForm(undefined, program), of = program }: { onChange?: (f: ReferralForm) => void; initial?: ReferralForm; of?: ProgramLike }) {
  const [value, setValue] = useState(initial);
  return (
    <ReferralSection
      value={value}
      program={of}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    />
  );
}

const last = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.at(-1)?.[0] as ReferralForm;

describe("referral form", () => {
  it("starts off with defaults on the main counter", () => {
    expect(referralForm(undefined, program)).toEqual({ on: false, counter: "stamps", referrerBonus: 1, friendBonus: 1, maxPer30Days: 5 });
    expect(toReferral(referralForm(undefined, program), program)).toBeNull();
  });

  it("round-trips a saved block", () => {
    const block = { counter: "stamps", referrerBonus: 2, friendBonus: 0, maxPer30Days: 10 };
    const form = referralForm(block, program);
    expect(form).toEqual({ on: true, ...block });
    expect(toReferral(form, program)).toEqual(block);
  });

  it("falls back to the main counter when the chosen one is gone", () => {
    const form: ReferralForm = { on: true, counter: "gone", referrerBonus: 1, friendBonus: 1, maxPer30Days: 5 };
    expect(toReferral(form, program)).toMatchObject({ counter: "stamps" });
  });

  it.each([
    ["referral.friendBonus", "friendBonus"],
    ["referral.counter", "counter"],
    ["referral.maxPer30Days", "maxPer30Days"],
    ["referral", "counter"],
    ["tiers.basis", undefined],
  ])("maps the refused field %s", (path, field) => {
    expect(referralField(path)).toBe(field);
  });
});

describe("ReferralSection", () => {
  it("shows the settings only while it is on", async () => {
    const onChange = vi.fn();
    renderWithProviders(<Echo onChange={onChange} />);
    expect(screen.getByRole("group", { name: "Invite a friend" })).toBeTruthy();
    expect(screen.queryByLabelText("Bonus to the referrer")).toBeNull();
    await userEvent.click(screen.getByRole("switch", { name: "Guests invite friends" }));
    expect(last(onChange).on).toBe(true);
    expect((screen.getByLabelText("Bonus to the referrer") as HTMLInputElement).value).toBe("1");
    expect((screen.getByLabelText("Bonus to the friend") as HTMLInputElement).value).toBe("1");
    expect((screen.getByLabelText("Bonuses per referrer in 30 days, at most") as HTMLInputElement).value).toBe("5");
    expect((screen.getByLabelText("Counter") as HTMLSelectElement).value).toBe("stamps");
  });

  it("edits the bonuses and marks values out of range", async () => {
    const onChange = vi.fn();
    renderWithProviders(<Echo onChange={onChange} initial={{ ...referralForm(undefined, program), on: true }} />);
    const referrer = screen.getByLabelText("Bonus to the referrer") as HTMLInputElement;
    await userEvent.clear(referrer);
    await userEvent.type(referrer, "0");
    expect(referrer.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("A whole number from 1 to 100")).toBeTruthy();
    await userEvent.clear(referrer);
    await userEvent.type(referrer, "3");
    expect(referrer.getAttribute("aria-invalid")).not.toBe("true");
    expect(last(onChange).referrerBonus).toBe(3);
    const friend = screen.getByLabelText("Bonus to the friend") as HTMLInputElement;
    await userEvent.clear(friend);
    await userEvent.type(friend, "0");
    expect(friend.getAttribute("aria-invalid")).not.toBe("true");
    expect(last(onChange).friendBonus).toBe(0);
    const cap = screen.getByLabelText("Bonuses per referrer in 30 days, at most") as HTMLInputElement;
    await userEvent.clear(cap);
    await userEvent.type(cap, "101");
    expect(cap.getAttribute("aria-invalid")).toBe("true");
  });

  it("keeps welcome plus the friend's bonus below the cheapest reward", async () => {
    renderWithProviders(<Echo initial={{ ...referralForm(undefined, program), on: true }} />);
    const friend = screen.getByLabelText("Bonus to the friend") as HTMLInputElement;
    await userEvent.clear(friend);
    await userEvent.type(friend, "5");
    expect(friend.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("Welcome plus the friend's bonus must be less than the cheapest reward (6).")).toBeTruthy();
  });

  it("offers every counter of the program", async () => {
    const onChange = vi.fn();
    renderWithProviders(<Echo of={twoCounters} onChange={onChange} initial={{ ...referralForm(undefined, twoCounters), on: true }} />);
    const select = screen.getByLabelText("Counter") as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.value)).toEqual(["points", "visits"]);
    await userEvent.selectOptions(select, "visits");
    expect(last(onChange).counter).toBe("visits");
  });

  it("marks a field the server refused", () => {
    renderWithProviders(<ReferralSection value={{ ...referralForm(undefined, program), on: true }} program={program} onChange={() => {}} refused="friendBonus" />);
    expect(screen.getByLabelText("Bonus to the friend").getAttribute("aria-invalid")).toBe("true");
  });

  it("is read-only when locked", () => {
    renderWithProviders(<ReferralSection value={{ ...referralForm(undefined, program), on: true }} program={program} onChange={() => {}} locked />);
    expect((screen.getByRole("switch", { name: "Guests invite friends" }) as HTMLButtonElement).disabled).toBe(true);
    for (const label of ["Counter", "Bonus to the referrer", "Bonus to the friend", "Bonuses per referrer in 30 days, at most"]) {
      expect((screen.getByLabelText(label) as HTMLInputElement).disabled).toBe(true);
    }
  });

  it("is in Russian for a Russian Owner", () => {
    renderWithProviders(<Echo initial={{ ...referralForm(undefined, program), on: true }} />, { locale: "ru" });
    expect(screen.getByRole("group", { name: "Приглашение друга" })).toBeTruthy();
    expect(screen.getByLabelText("Бонус пригласившему")).toBeTruthy();
    expect(screen.getByLabelText("Бонус другу")).toBeTruthy();
  });
});

import { describe, expect, it } from "vitest";
import { protocolExampleProgram } from "../test-utils.tsx";
import type { ProgramLike } from "../types.ts";
import { stampCard } from "./card.ts";

const program = protocolExampleProgram();

describe("stampCard", () => {
  it("balance 0: empty card, reward not reached", () => {
    expect(stampCard(program, 0)).toEqual({
      slots: 6,
      filled: 0,
      extra: 0,
      rewards: [{ id: "free-coffee", cost: 6, title: "Бесплатный кофе", reached: false }],
      next: { reward: { id: "free-coffee", cost: 6, title: "Бесплатный кофе", reached: false }, missing: 6 },
    });
  });

  it("0 < balance < cost: partly filled", () => {
    expect(stampCard(program, 4)).toMatchObject({ slots: 6, filled: 4, extra: 0, next: { missing: 2 } });
  });

  it("balance = cost: full card, reward reached, nothing next", () => {
    const card = stampCard(program, 6);
    expect(card).toMatchObject({ filled: 6, extra: 0, rewards: [{ reached: true }] });
    expect(card?.next).toBeUndefined();
  });

  it("balance > cost: extra goes to the next card", () => {
    expect(stampCard(program, 8)).toMatchObject({ slots: 6, filled: 6, extra: 2, rewards: [{ reached: true }] });
  });

  it("several rewards: the card is as long as the largest cost", () => {
    const twoRewards: ProgramLike = {
      ...program,
      rewards: [
        { id: "big", counter: "stamps", cost: 6 },
        { id: "small", counter: "stamps", cost: 3, attrs: { public: { title: "  " } } },
        { id: "other", counter: "visits", cost: 1 },
      ],
    };
    const card = stampCard(twoRewards, 4);
    expect(card?.slots).toBe(6);
    expect(card?.rewards).toEqual([
      { id: "small", cost: 3, reached: true },
      { id: "big", cost: 6, reached: false },
    ]);
    expect(card?.next).toEqual({ reward: { id: "big", cost: 6, reached: false }, missing: 2 });
  });

  it("no stamps counter or no reward for it: null (fallback view)", () => {
    expect(stampCard({ ...program, counters: { visits: {} } }, 3)).toBeNull();
    expect(stampCard({ ...program, rewards: [] }, 3)).toBeNull();
    expect(stampCard({ ...program, rewards: [{ id: "v", counter: "visits", cost: 2 }] }, 3)).toBeNull();
  });

  it("treats a negative or fractional balance defensively", () => {
    expect(stampCard(program, -2)).toMatchObject({ filled: 0, extra: 0 });
    expect(stampCard(program, 2.7)).toMatchObject({ filled: 2 });
  });
});

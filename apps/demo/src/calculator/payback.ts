// The payback of a stamps Program for one month. One visit is one purchase and one Stamp, and every
// full card is redeemed: the cautious case. Money is in kopecks, as in the protocol.

export type PaybackInput = {
  /** Visits a month of the guests who will have a card. */
  visits: number;
  receipt: number;
  /** What stays of a receipt after the cost of goods. */
  marginPercent: number;
  /** What a Reward costs the business itself. */
  rewardCost: number;
  /** Stamps to a Reward. */
  stamps: number;
  /** The service, a month. */
  fee: number;
  /** The guest takes the Reward instead of a purchase they would have paid for: its margin is lost too. */
  replacesPurchase: boolean;
  /** Growth of visits the Owner expects. */
  growthPercent?: number | undefined;
};

export type Payback = {
  /** Extra visits a month that cover all costs; `null` when no growth does. `percent` needs visits to compare with. */
  breakEven: { visits: number; percent: number | undefined } | null;
  /** The month with the expected growth. */
  month?: { extraVisits: number; extraRevenue: number; extraMargin: number; rewards: number; rewardsCost: number; net: number };
};

/** Rounds up, but not because of a floating point tail. */
const ceil = (value: number) => Math.ceil(Number(value.toFixed(6)));

export function payback(input: PaybackInput): Payback {
  const { visits, receipt, marginPercent, stamps, fee, growthPercent } = input;
  const margin = (receipt * marginPercent) / 100;
  const reward = input.rewardCost + (input.replacesPurchase ? margin : 0);
  // Every visit, also an extra one, earns 1/stamps of a Reward.
  const costPerVisit = reward / stamps;
  const profitPerExtraVisit = margin - costPerVisit;
  const costs = visits * costPerVisit + fee;

  let breakEven: Payback["breakEven"];
  if (costs === 0) breakEven = { visits: 0, percent: visits > 0 ? 0 : undefined };
  else if (profitPerExtraVisit <= 0) breakEven = null;
  else {
    const extra = costs / profitPerExtraVisit;
    breakEven = { visits: ceil(extra), percent: visits > 0 ? (extra / visits) * 100 : undefined };
  }
  if (growthPercent === undefined) return { breakEven };

  const extraVisits = (visits * growthPercent) / 100;
  const rewards = (visits + extraVisits) / stamps;
  const extraMargin = extraVisits * margin;
  const rewardsCost = rewards * reward;
  return { breakEven, month: { extraVisits, extraRevenue: extraVisits * receipt, extraMargin, rewards, rewardsCost, net: extraMargin - rewardsCost - fee } };
}

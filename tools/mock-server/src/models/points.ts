// Receipt rules of a counter (docs/protocol.md, «Баллы, чеки и сгорание»): cashback units of a
// receipt and the largest Points discount on it. Receipt amounts are kopecks; 1 unit = 1 ruble.

/** Units for a receipt of `receiptAmount` kopecks at `basisPoints` hundredths of a percent. */
export function pointsForReceipt(receiptAmount: number, basisPoints: number): number {
  return Math.floor((receiptAmount * basisPoints) / 1_000_000);
}

/** The largest discount in rubles (= units) on a receipt of `receiptAmount` kopecks. */
export function allowedDiscount(receiptAmount: number, maxPercent: number): number {
  return Math.floor((receiptAmount * maxPercent) / 10_000);
}

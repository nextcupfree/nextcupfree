// Public API of the accrual-control slice.

/** `/reports/accruals` page (Owner), loaded on demand. */
export const lazyAccrualControlPage = async () => ({ Component: (await import("./AccrualControlPage.tsx")).AccrualControlPage });

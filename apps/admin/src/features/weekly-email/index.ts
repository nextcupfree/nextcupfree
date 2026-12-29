// Public API of the weekly-email slice.
export { WeeklyEmailSwitch } from "./WeeklyEmailSwitch.tsx";

/** `/unsubscribe` page (anyone with the link of a Weekly email), loaded on demand. */
export const lazyUnsubscribePage = async () => ({ Component: (await import("./UnsubscribePage.tsx")).UnsubscribePage });

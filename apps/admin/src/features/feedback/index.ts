// Public API of the feedback slice: the unread badge (main bundle) and the Feedback pages (loaded on demand).
export { unreadBadge, UnreadFeedbackProvider, useUnreadFeedback, useUnreadFeedbackContext, type UnreadFeedback } from "./unread.tsx";

/** `/feedback` page (Owner), loaded on demand. */
export const lazyFeedbackPage = async () => ({ Component: (await import("./FeedbackPage.tsx")).FeedbackPage });

/** `/feedback/stats` page (Owner), loaded on demand. */
export const lazyFeedbackStatsPage = async () => ({ Component: (await import("./FeedbackStatsPage.tsx")).FeedbackStatsPage });

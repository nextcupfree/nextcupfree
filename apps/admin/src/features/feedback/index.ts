// Public API of the feedback slice: the unread badge (main bundle) and the Feedback page (loaded on demand).
export { unreadBadge, UnreadFeedbackProvider, useUnreadFeedback, useUnreadFeedbackContext, type UnreadFeedback } from "./unread.tsx";

/** `/feedback` page (Owner), loaded on demand. */
export const lazyFeedbackPage = async () => ({ Component: (await import("./FeedbackPage.tsx")).FeedbackPage });

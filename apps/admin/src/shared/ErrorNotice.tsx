// Mirrors apps/client/src/shared/ErrorNotice.tsx; keep behavior in sync.
import { Button, coreMessages, Notice, Stack, useT } from "@nextcupfree/ui";
import type { ReactNode } from "react";
import { describeError } from "./errors.ts";

export type ErrorNoticeProps = {
  error: unknown;
  /** Shown as "Retry" when the error is retryable. */
  onRetry?: () => void;
  /** Overrides the message for specific protocol codes. */
  messages?: Partial<Record<string, ReactNode>>;
};

/** Localized protocol error with an optional retry button. */
export function ErrorNotice({ error, onRetry, messages }: ErrorNoticeProps) {
  const t = useT(coreMessages);
  const described = describeError(error);
  const text = messages?.[described.code] ?? t(described.key);
  return (
    <Notice tone={described.unavailable ? "info" : "error"}>
      <Stack gap={2} align="start">
        <span>{text}</span>
        {onRetry && described.retryable ? (
          <Button variant="secondary" onClick={onRetry}>
            {t("action.retry")}
          </Button>
        ) : null}
      </Stack>
    </Notice>
  );
}

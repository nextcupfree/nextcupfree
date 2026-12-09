import { Notice, useT } from "@nextcupfree/ui";
import { detailNumber, detailString, protocolCode } from "./error-details.ts";
import { ErrorNotice } from "./ErrorNotice.tsx";
import { imageMessages } from "./image-messages.ts";
import type { ImageProblem } from "./images.ts";
import type { UploadError } from "./useImageUpload.ts";

const reasons: readonly ImageProblem[] = ["empty", "tooLarge", "type", "dimensions"];

/** Why an upload failed: the file's problem, the quota, or the protocol error with «Повторить». */
export function ImageUploadError({ error, onRetry }: { error: UploadError | null; onRetry: () => void }) {
  const t = useT(imageMessages);
  if (!error) return null;
  if ("problem" in error) return <Notice tone="warning">{t(`image.${error.problem}`)}</Notice>;
  const { cause } = error;
  const reason = protocolCode(cause) === "VALIDATION_FAILED" ? detailString(cause, "reason") : undefined;
  if (reason && (reasons as readonly string[]).includes(reason)) return <Notice tone="warning">{t(`image.${reason as ImageProblem}`)}</Notice>;
  if (protocolCode(cause) === "QUOTA_EXCEEDED") return <Notice tone="warning">{t("image.quota", { limit: detailNumber(cause, "limit") ?? 20 })}</Notice>;
  return <ErrorNotice error={cause} onRetry={onRetry} />;
}

// Errors of the setup forms: plan quota and the invalid field of VALIDATION_FAILED.
import { Notice, useT } from "@nextcupfree/ui";
import { detailNumber, detailString, protocolCode } from "../../shared/error-details.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { businessMessages } from "./messages.ts";
import { PlanLink } from "../../shared/PlanLock.tsx";

/** "Check this field." when VALIDATION_FAILED names `field`. */
export function useFieldError(error: unknown): (field: string) => string | undefined {
  const t = useT(businessMessages);
  const invalid = protocolCode(error) === "VALIDATION_FAILED" ? detailString(error, "field") : undefined;
  return (field) => (invalid === field ? t("field.invalid") : undefined);
}

/** QUOTA_EXCEEDED with its limit; other errors as the core message. */
export function SetupError({ error }: { error: unknown }) {
  const t = useT(businessMessages);
  if (protocolCode(error) === "QUOTA_EXCEEDED") {
    const limit = detailNumber(error, "limit");
    if (limit !== undefined) return <Notice tone="warning">{t("quota.exceeded", { limit })}</Notice>;
  }
  return <ErrorNotice error={error} />;
}

/** Disabled "Add" explanation when the plan quota is used up. */
export function QuotaLock({ limit }: { limit: number }) {
  const t = useT(businessMessages);
  return (
    <span className="ncf-muted">
      {t("quota.locked", { limit })} <PlanLink />
    </span>
  );
}

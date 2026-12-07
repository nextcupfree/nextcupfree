import { coreMessages } from "../../i18n/core-messages.ts";
import { useT } from "../../i18n/I18nProvider.tsx";
import "./Spinner.css";

export type SpinnerProps = {
  /** Accessible label; defaults to "Loading…" in the current language. */
  label?: string;
  size?: "s" | "m";
};

/** Loading indicator announced to screen readers. */
export function Spinner({ label, size = "m" }: SpinnerProps) {
  const t = useT(coreMessages);
  return (
    <span className={`ncf-spinner-status ncf-spinner-status--${size}`} role="status" aria-label={label ?? t("status.loading")}>
      <span className="ncf-spinner" aria-hidden="true" />
    </span>
  );
}

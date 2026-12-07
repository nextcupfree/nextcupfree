import type { ButtonHTMLAttributes } from "react";
import "../Spinner/Spinner.css";
import "./Button.css";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: "m" | "l";
  fullWidth?: boolean;
  /** Shows a spinner, sets `aria-busy` and blocks clicks. */
  loading?: boolean;
};

export function Button({
  variant = "primary",
  size = "m",
  fullWidth = false,
  loading = false,
  disabled,
  className,
  type = "button",
  children,
  ...rest
}: ButtonProps) {
  const classes = ["ncf-button", `ncf-button--${variant}`, `ncf-button--${size}`];
  if (fullWidth) classes.push("ncf-button--full");
  if (className) classes.push(className);
  return (
    <button
      {...rest}
      type={type}
      className={classes.join(" ")}
      disabled={disabled === true || loading}
      aria-busy={loading || undefined}
    >
      {loading ? <span className="ncf-spinner" aria-hidden="true" /> : null}
      <span className="ncf-button__label">{children}</span>
    </button>
  );
}

import { useId, type ReactNode } from "react";
import "./Field.css";

export type FieldControlProps = {
  id: string;
  "aria-invalid": true | undefined;
  "aria-describedby": string | undefined;
};

export type FieldProps = {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  /** Overrides the generated control id. */
  id?: string | undefined;
  /** Renders the control with the ids and ARIA attributes linking it to the label, hint and error. */
  children: (control: FieldControlProps) => ReactNode;
};

/** Label, control, hint and error with accessible wiring. Shared by the form fields. */
export function Field({ label, hint, error, id, children }: FieldProps) {
  const generated = useId();
  const controlId = id ?? `${generated}-control`;
  const hintId = hint ? `${generated}-hint` : undefined;
  const errorId = error ? `${generated}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;
  return (
    <div className={error ? "ncf-field ncf-field--invalid" : "ncf-field"}>
      <label className="ncf-field__label" htmlFor={controlId}>
        {label}
      </label>
      {children({ id: controlId, "aria-invalid": error ? true : undefined, "aria-describedby": describedBy })}
      {hint ? (
        <p className="ncf-field__hint" id={hintId}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p className="ncf-field__error" id={errorId}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

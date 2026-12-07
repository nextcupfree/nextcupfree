import { useId, type ReactNode } from "react";
import "./Switch.css";

export type SwitchProps = {
  label: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  hint?: ReactNode;
  disabled?: boolean;
};

/** On/off toggle (`role="switch"`). */
export function Switch({ label, checked, onChange, hint, disabled }: SwitchProps) {
  const id = useId();
  return (
    <div className="ncf-switch-field">
      <button
        type="button"
        role="switch"
        className="ncf-switch"
        aria-checked={checked}
        aria-labelledby={`${id}-label`}
        aria-describedby={hint ? `${id}-hint` : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
      >
        <span className="ncf-switch__thumb" aria-hidden="true" />
      </button>
      <div className="ncf-switch-field__text">
        <span className="ncf-switch-field__label" id={`${id}-label`}>
          {label}
        </span>
        {hint ? (
          <span className="ncf-switch-field__hint" id={`${id}-hint`}>
            {hint}
          </span>
        ) : null}
      </div>
    </div>
  );
}

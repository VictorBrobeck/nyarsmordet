// Talväljare med Färre/Fler, tryckytor minst 44 px. Värdet visas stort mellan knapparna.
import { useId } from 'react';

interface StepperProps {
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  lessLabel: string;
  moreLabel: string;
  onChange: (v: number) => void;
  disabled?: boolean;
}

export function Stepper({ label, hint, value, min, max, lessLabel, moreLabel, onChange, disabled = false }: StepperProps) {
  const id = useId();
  return (
    <div className="stepper" role="group" aria-labelledby={id}>
      <span id={id} className="stepper__label">
        {label}
      </span>
      <div className="stepper__row">
        <button type="button" className="nm-button-secondary stepper__btn" aria-label={`${lessLabel}: ${label}`} disabled={disabled || value <= min} onClick={() => onChange(Math.max(min, value - 1))}>
          −
        </button>
        <output className="stepper__value" aria-live="polite">
          {value}
        </output>
        <button type="button" className="nm-button-secondary stepper__btn" aria-label={`${moreLabel}: ${label}`} disabled={disabled || value >= max} onClick={() => onChange(Math.min(max, value + 1))}>
          +
        </button>
      </div>
      {hint ? <p className="muted stepper__hint">{hint}</p> : null}
    </div>
  );
}

import { useState } from "react";
import { getPasswordRequirements, PASSWORD_MIN_LENGTH } from "../../utils/password";
import {
  authFieldClassName,
  authFieldErrorClassName,
  authLabelClassName,
} from "../Layout/AuthLayout";

type PasswordFieldProps = {
  id: string;
  value: string;
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
  error?: string;
  autoFocus?: boolean;
  showRequirements?: boolean;
};

export default function PasswordField({
  id,
  value,
  onChange,
  label = "PASSWORD",
  placeholder = "Create a password",
  error,
  autoFocus = false,
  showRequirements = true,
}: PasswordFieldProps) {
  const [showPassword, setShowPassword] = useState(false);
  const descriptionIds = [
    showRequirements && `${id}-requirements`,
    error && `${id}-error`,
  ].filter(Boolean).join(" ");

  return (
    <div>
      {label && <label htmlFor={id} className={authLabelClassName}>{label}</label>}
      <div className="relative">
        <input
          id={id}
          type={showPassword ? "text" : "password"}
          autoComplete="new-password"
          aria-describedby={descriptionIds || undefined}
          aria-invalid={Boolean(error)}
          required
          autoFocus={autoFocus}
          minLength={showRequirements ? PASSWORD_MIN_LENGTH : undefined}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          className={`${error ? authFieldErrorClassName : authFieldClassName} pr-16`}
        />
        <button
          type="button"
          aria-label={`${showPassword ? "Hide" : "Show"} ${label.toLowerCase()}`}
          aria-controls={id}
          aria-pressed={showPassword}
          onClick={() => setShowPassword((visible) => !visible)}
          className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-medium text-text-muted transition hover:text-text-primary cursor-pointer"
        >
          {showPassword ? "Hide" : "Show"}
        </button>
      </div>
      {showRequirements && (
        <ul
          id={`${id}-requirements`}
          aria-label="Password requirements"
          className="mt-3 grid list-disc grid-cols-2 gap-x-6 gap-y-1 pl-4 text-xs leading-5"
        >
          {getPasswordRequirements(value).map(({ label: requirementLabel, met }) => (
            <li
              key={requirementLabel}
              className={`transition-colors duration-300 ease-in-out motion-reduce:transition-none ${met ? "text-green-400" : "text-red-400"}`}
            >
              {requirementLabel}
              <span className="sr-only">{met ? " — satisfied" : " — not satisfied"}</span>
            </li>
          ))}
        </ul>
      )}
      {error && <p id={`${id}-error`} className="mt-2 text-sm text-red-100">{error}</p>}
    </div>
  );
}

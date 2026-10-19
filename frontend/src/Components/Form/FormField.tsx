import type { ReactNode } from "react";

export interface FormFieldProps {
  id?: string;
  label?: ReactNode;
  description?: ReactNode;
  error?: string;
  required?: boolean;
  counter?: { current: number; max: number };
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function FormField({
  id,
  label,
  description,
  error,
  required,
  counter,
  action,
  children,
  className = "",
}: FormFieldProps) {
  return (
    <div className={`space-y-2 ${className}`}>
      {(label || action || counter) && (
        <div className="flex items-center justify-between gap-2">
          {label && (
            <label
              htmlFor={id}
              className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-text-secondary"
            >
              <span>{label}</span>
              {required && <span className="text-rose-400 font-bold">*</span>}
            </label>
          )}
          <div className="flex items-center gap-3 ml-auto">
            {counter && (
              <span
                className={`text-xs font-mono ${
                  counter.current > counter.max
                    ? "text-red-400 font-bold"
                    : counter.current >= counter.max * 0.9
                    ? "text-amber-400"
                    : "text-text-subtle"
                }`}
              >
                {counter.current} / {counter.max}
              </span>
            )}
            {action}
          </div>
        </div>
      )}

      {children}

      {description && !error && (
        <p className="text-xs text-text-muted leading-relaxed">{description}</p>
      )}

      {error && (
        <p className="text-xs font-medium text-red-400 flex items-center gap-1.5 animate-fadeIn">
          <svg
            className="h-3.5 w-3.5 shrink-0"
            fill="currentColor"
            viewBox="0 0 20 20"
          >
            <path
              fillRule="evenodd"
              d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z"
              clipRule="evenodd"
            />
          </svg>
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}

export default FormField;

import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "outline"
  | "ghost"
  | "danger"
  | "accent";

export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  children?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = "primary",
      size = "md",
      isLoading = false,
      leftIcon,
      rightIcon,
      children,
      className = "",
      disabled,
      ...props
    },
    ref
  ) => {
    const baseStyles =
      "inline-flex items-center justify-center font-semibold transition-all duration-200 cursor-pointer select-none rounded-xl focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-[#090c12] disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none active:scale-[0.98]";

    const sizeStyles = {
      sm: "px-3 py-1.5 text-xs gap-1.5",
      md: "px-4 py-2.5 text-sm gap-2",
      lg: "px-6 py-3.5 text-base gap-2.5",
    }[size];

    const variantStyles = {
      primary:
        "bg-gradient-to-r from-[#7d38e8] to-[#9247ff] hover:from-[#8a4af0] hover:to-[#9e5bff] text-white shadow-[0_8px_24px_rgba(125,56,232,0.35)] hover:shadow-[0_12px_30px_rgba(125,56,232,0.48)] border border-white/10 focus:ring-[#8d74ff]/60",
      secondary:
        "bg-white/[0.06] hover:bg-white/[0.1] text-[#ececf2] border border-white/[0.1] hover:border-white/[0.18] focus:ring-white/20",
      outline:
        "bg-transparent hover:bg-white/[0.06] text-[#c9c6d6] hover:text-white border border-white/[0.14] hover:border-white/[0.28] focus:ring-white/20",
      ghost:
        "bg-transparent hover:bg-white/[0.06] text-[#9b99aa] hover:text-white border border-transparent focus:ring-white/20",
      danger:
        "bg-red-500/15 hover:bg-red-500/25 text-[#ff8080] hover:text-[#ff9999] border border-red-500/30 focus:ring-red-500/40 shadow-[0_4px_16px_rgba(239,68,68,0.15)]",
      accent:
        "bg-gradient-to-r from-[#00b4d8] to-[#7209b7] hover:from-[#00c6eb] hover:to-[#8311d0] text-white shadow-[0_8px_24px_rgba(0,180,216,0.3)] hover:shadow-[0_12px_30px_rgba(0,180,216,0.42)] border border-white/10 focus:ring-[#00b4d8]/60",
    }[variant];

    return (
      <button
        ref={ref}
        disabled={disabled || isLoading}
        className={`${baseStyles} ${sizeStyles} ${variantStyles} ${className}`}
        {...props}
      >
        {isLoading ? (
          <svg
            className="animate-spin -ml-0.5 h-4 w-4 text-current"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
          >
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
            />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
            />
          </svg>
        ) : (
          leftIcon
        )}
        <span>{children}</span>
        {!isLoading && rightIcon}
      </button>
    );
  }
);

Button.displayName = "Button";
export default Button;

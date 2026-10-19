import type { ReactNode } from "react";

export type BadgeVariant =
  | "purple"
  | "cyan"
  | "emerald"
  | "amber"
  | "rose"
  | "slate"
  | "outline";

export type BadgeSize = "sm" | "md" | "lg";

export interface BadgeProps {
  variant?: BadgeVariant;
  size?: BadgeSize;
  children: ReactNode;
  icon?: ReactNode;
  onRemove?: () => void;
  onClick?: () => void;
  className?: string;
  interactive?: boolean;
}

export function Badge({
  variant = "purple",
  size = "md",
  children,
  icon,
  onRemove,
  onClick,
  className = "",
  interactive = false,
}: BadgeProps) {
  const sizeStyles = {
    sm: "px-2 py-0.5 text-xs gap-1",
    md: "px-2.5 py-1 text-xs gap-1.5",
    lg: "px-3.5 py-1.5 text-sm gap-2",
  }[size];

  const variantStyles = {
    purple:
      "bg-brand-500/15 text-brand-200 border border-brand-500/30 shadow-sm",
    cyan: "bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 shadow-sm",
    emerald:
      "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shadow-sm",
    amber:
      "bg-amber-500/15 text-amber-300 border border-amber-500/30 shadow-sm",
    rose: "bg-rose-500/15 text-rose-300 border border-rose-500/30 shadow-sm",
    slate:
      "bg-white/[0.06] text-text-secondary border border-white/[0.1] shadow-inner",
    outline:
      "bg-transparent text-text-muted border border-white/[0.15] hover:border-white/30 hover:text-white",
  }[variant];

  const interactiveStyles =
    interactive || onClick
      ? "cursor-pointer hover:scale-105 active:scale-95 transition-transform"
      : "";

  return (
    <span
      onClick={onClick}
      className={`inline-flex items-center font-medium rounded-lg transition-colors ${sizeStyles} ${variantStyles} ${interactiveStyles} ${className}`}
    >
      {icon && <span className="shrink-0">{icon}</span>}
      <span className="truncate">{children}</span>
      {onRemove && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className="ml-0.5 -mr-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full text-current/70 hover:bg-white/20 hover:text-white focus:outline-none transition-colors"
          aria-label="Remove tag"
        >
          ×
        </button>
      )}
    </span>
  );
}

export default Badge;

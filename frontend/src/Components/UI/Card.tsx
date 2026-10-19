import type { ReactNode } from "react";

export interface CardProps {
  title?: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
  id?: string;
  glow?: boolean;
}

export function Card({
  title,
  subtitle,
  icon,
  action,
  children,
  footer,
  className = "",
  id,
  glow = false,
}: CardProps) {
  return (
    <section
      id={id}
      className={`relative overflow-hidden rounded-2xl border border-border-subtle bg-surface-card/90 shadow-xl backdrop-blur-xl transition-all duration-300 ${
        glow ? "hover:border-brand-primary/30 shadow-brand-glow/20" : ""
      } ${className}`}
    >
      {(title || icon || action) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle px-6 py-4">
          <div className="flex items-center gap-3">
            {icon && (
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-brand-300 shadow-inner">
                {icon}
              </div>
            )}
            <div>
              {title && (
                <h2 className="text-base font-bold tracking-tight text-text-primary">
                  {title}
                </h2>
              )}
              {subtitle && (
                <p className="text-xs text-text-muted mt-0.5">{subtitle}</p>
              )}
            </div>
          </div>
          {action && <div className="flex items-center gap-2">{action}</div>}
        </div>
      )}

      <div className="p-6">{children}</div>

      {footer && (
        <div className="border-t border-border-subtle bg-white/[0.02] px-6 py-4">
          {footer}
        </div>
      )}
    </section>
  );
}

export default Card;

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
      className={`relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#10141e]/90 shadow-[0_16px_50px_rgba(0,0,0,0.35)] backdrop-blur-xl transition-all duration-300 ${
        glow ? "hover:border-[#8d74ff]/30 shadow-[0_0_30px_rgba(141,116,255,0.06)]" : ""
      } ${className}`}
    >
      {(title || icon || action) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] px-6 py-4.5">
          <div className="flex items-center gap-3">
            {icon && (
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.04] text-[#b6a0ff] shadow-inner">
                {icon}
              </div>
            )}
            <div>
              {title && (
                <h2 className="text-base font-bold tracking-tight text-[#f2f1f8]">
                  {title}
                </h2>
              )}
              {subtitle && (
                <p className="text-xs text-[#8c91a0] mt-0.5">{subtitle}</p>
              )}
            </div>
          </div>
          {action && <div className="flex items-center gap-2">{action}</div>}
        </div>
      )}

      <div className="p-6">{children}</div>

      {footer && (
        <div className="border-t border-white/[0.07] bg-white/[0.02] px-6 py-4">
          {footer}
        </div>
      )}
    </section>
  );
}

export default Card;

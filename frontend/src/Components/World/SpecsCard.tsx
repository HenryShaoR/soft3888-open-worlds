import type { ReactNode } from "react";
import { Shield } from "lucide-react";

export interface SpecsRowProps {
  label: ReactNode;
  value: ReactNode;
}

export function SpecsRow({ label, value }: SpecsRowProps) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-text-muted shrink-0">{label}</span>
      <div className="font-semibold text-white text-right truncate">{value}</div>
    </div>
  );
}

export interface SpecsCardProps {
  title?: string;
  icon?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}

export function SpecsCard({
  title = "Specifications",
  icon = <Shield className="h-5 w-5 text-brand-primary" />,
  children,
  footer,
  className = "",
}: SpecsCardProps) {
  return (
    <div
      className={`rounded-2xl border border-white/[0.08] bg-surface-card/90 p-6 shadow-2xl backdrop-blur-xl space-y-5 ${className}`}
    >
      <div className="flex items-center gap-2.5 pb-4 border-b border-white/[0.08]">
        {icon}
        <h3 className="text-base font-bold text-white">{title}</h3>
      </div>

      <div className="space-y-3.5 text-xs">{children}</div>

      {footer && (
        <div className="mt-4 pt-4 border-t border-white/[0.08]">{footer}</div>
      )}
    </div>
  );
}

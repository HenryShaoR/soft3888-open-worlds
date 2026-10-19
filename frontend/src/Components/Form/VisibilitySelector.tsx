import { Globe, Lock, Users, Sparkles, Shield, Check } from "lucide-react";

export interface VisibilitySelectorProps {
  isPrivate: boolean;
  onChange: (isPrivate: boolean) => void;
  disabled?: boolean;
}

export function VisibilitySelector({
  isPrivate,
  onChange,
  disabled = false,
}: VisibilitySelectorProps) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      {/* Public Option Card */}
      <div
        role="radio"
        aria-checked={!isPrivate}
        tabIndex={disabled ? -1 : 0}
        onClick={() => !disabled && onChange(false)}
        onKeyDown={(e) => {
          if (!disabled && (e.key === " " || e.key === "Enter")) {
            e.preventDefault();
            onChange(false);
          }
        }}
        className={`group relative flex flex-col justify-between rounded-2xl border p-5 transition-all duration-200 cursor-pointer select-none ${
          !isPrivate
            ? "border-brand-primary bg-brand-950/90 ring-2 ring-brand-primary/30 shadow-brand-glow/20"
            : "border-white/[0.08] bg-white/[0.03] hover:border-white/[0.18] hover:bg-white/[0.05]"
        } ${disabled ? "opacity-50 pointer-events-none" : ""}`}
      >
        <div>
          <div className="flex items-center justify-between gap-3 mb-3">
            <div
              className={`flex h-11 w-11 items-center justify-center rounded-xl border transition-colors ${
                !isPrivate
                  ? "border-brand-primary/40 bg-brand-primary/20 text-brand-200"
                  : "border-white/[0.08] bg-white/[0.04] text-text-muted"
              }`}
            >
              <Globe className="h-5 w-5" />
            </div>
            <div
              className={`flex h-6 w-6 items-center justify-center rounded-full border transition-all ${
                !isPrivate
                  ? "border-brand-primary bg-brand-primary text-white shadow"
                  : "border-white/[0.16] bg-transparent"
              }`}
            >
              {!isPrivate && <Check className="h-3.5 w-3.5 stroke-[3]" />}
            </div>
          </div>

          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <span>Public World</span>
            <span className="rounded-md bg-brand-primary/20 px-2 py-0.5 text-2xs font-bold uppercase tracking-wider text-brand-200">
              Recommended
            </span>
          </h3>

          <p className="mt-1.5 text-xs text-text-muted leading-relaxed">
            Anyone in the OpenWorld community can explore, read lore, like, and remix.
          </p>

          <ul className="mt-3.5 space-y-1.5 border-t border-white/[0.06] pt-3 text-xs text-text-muted">
            <li className="flex items-center gap-2">
              <Sparkles className="h-3 w-3 text-brand-300" />
              <span>Visible on Global Explore & Search</span>
            </li>
            <li className="flex items-center gap-2">
              <Users className="h-3 w-3 text-cyan-400" />
              <span>Community comments & wiki contributions</span>
            </li>
          </ul>
        </div>
      </div>

      {/* Private Option Card */}
      <div
        role="radio"
        aria-checked={isPrivate}
        tabIndex={disabled ? -1 : 0}
        onClick={() => !disabled && onChange(true)}
        onKeyDown={(e) => {
          if (!disabled && (e.key === " " || e.key === "Enter")) {
            e.preventDefault();
            onChange(true);
          }
        }}
        className={`group relative flex flex-col justify-between rounded-2xl border p-5 transition-all duration-200 cursor-pointer select-none ${
          isPrivate
            ? "border-cyan-400 bg-cyan-950/90 ring-2 ring-cyan-400/30 shadow-cyan-glow/20"
            : "border-white/[0.08] bg-white/[0.03] hover:border-white/[0.18] hover:bg-white/[0.05]"
        } ${disabled ? "opacity-50 pointer-events-none" : ""}`}
      >
        <div>
          <div className="flex items-center justify-between gap-3 mb-3">
            <div
              className={`flex h-11 w-11 items-center justify-center rounded-xl border transition-colors ${
                isPrivate
                  ? "border-cyan-400/40 bg-cyan-400/20 text-cyan-300"
                  : "border-white/[0.08] bg-white/[0.04] text-text-muted"
              }`}
            >
              <Lock className="h-5 w-5" />
            </div>
            <div
              className={`flex h-6 w-6 items-center justify-center rounded-full border transition-all ${
                isPrivate
                  ? "border-cyan-400 bg-cyan-400 text-dark-950 shadow"
                  : "border-white/[0.16] bg-transparent"
              }`}
            >
              {isPrivate && <Check className="h-3.5 w-3.5 stroke-[3]" />}
            </div>
          </div>

          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <span>Private World</span>
          </h3>

          <p className="mt-1.5 text-xs text-text-muted leading-relaxed">
            Only you can see, edit, and access this realm. Hidden from search and explore.
          </p>

          <ul className="mt-3.5 space-y-1.5 border-t border-white/[0.06] pt-3 text-xs text-text-muted">
            <li className="flex items-center gap-2">
              <Shield className="h-3 w-3 text-cyan-400" />
              <span>Restricted to your account only</span>
            </li>
            <li className="flex items-center gap-2">
              <Lock className="h-3 w-3 text-brand-300" />
              <span>Can be switched to Public anytime</span>
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}

export default VisibilitySelector;

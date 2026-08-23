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
            ? "border-[#8d74ff] bg-[#1a172c]/90 ring-2 ring-[#8d74ff]/30 shadow-[0_8px_30px_rgba(141,116,255,0.18)]"
            : "border-white/[0.08] bg-white/[0.03] hover:border-white/[0.18] hover:bg-white/[0.05]"
        } ${disabled ? "opacity-50 pointer-events-none" : ""}`}
      >
        <div>
          <div className="flex items-center justify-between gap-3 mb-3">
            <div
              className={`flex h-11 w-11 items-center justify-center rounded-xl border transition-colors ${
                !isPrivate
                  ? "border-[#8d74ff]/40 bg-[#8d74ff]/20 text-[#c7abff]"
                  : "border-white/[0.08] bg-white/[0.04] text-[#8c91a0]"
              }`}
            >
              <Globe className="h-5 w-5" />
            </div>
            <div
              className={`flex h-6 w-6 items-center justify-center rounded-full border transition-all ${
                !isPrivate
                  ? "border-[#8d74ff] bg-[#8d74ff] text-white shadow"
                  : "border-white/[0.16] bg-transparent"
              }`}
            >
              {!isPrivate && <Check className="h-3.5 w-3.5 stroke-[3]" />}
            </div>
          </div>

          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <span>Public World</span>
            <span className="rounded-md bg-[#8d74ff]/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#d3c6ff]">
              Recommended
            </span>
          </h3>

          <p className="mt-1.5 text-xs text-[#9ea3b2] leading-relaxed">
            Anyone in the OpenWorld community can explore, read lore, like, and remix.
          </p>

          <ul className="mt-3.5 space-y-1.5 border-t border-white/[0.06] pt-3 text-[11px] text-[#8c91a0]">
            <li className="flex items-center gap-2">
              <Sparkles className="h-3 w-3 text-[#b6a0ff]" />
              <span>Visible on Global Explore & Search</span>
            </li>
            <li className="flex items-center gap-2">
              <Users className="h-3 w-3 text-[#54d8e4]" />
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
            ? "border-[#54d8e4] bg-[#0c222b]/90 ring-2 ring-[#54d8e4]/30 shadow-[0_8px_30px_rgba(84,216,228,0.18)]"
            : "border-white/[0.08] bg-white/[0.03] hover:border-white/[0.18] hover:bg-white/[0.05]"
        } ${disabled ? "opacity-50 pointer-events-none" : ""}`}
      >
        <div>
          <div className="flex items-center justify-between gap-3 mb-3">
            <div
              className={`flex h-11 w-11 items-center justify-center rounded-xl border transition-colors ${
                isPrivate
                  ? "border-[#54d8e4]/40 bg-[#54d8e4]/20 text-[#72e5ff]"
                  : "border-white/[0.08] bg-white/[0.04] text-[#8c91a0]"
              }`}
            >
              <Lock className="h-5 w-5" />
            </div>
            <div
              className={`flex h-6 w-6 items-center justify-center rounded-full border transition-all ${
                isPrivate
                  ? "border-[#54d8e4] bg-[#54d8e4] text-[#08171c] shadow"
                  : "border-white/[0.16] bg-transparent"
              }`}
            >
              {isPrivate && <Check className="h-3.5 w-3.5 stroke-[3]" />}
            </div>
          </div>

          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <span>Private World</span>
          </h3>

          <p className="mt-1.5 text-xs text-[#9ea3b2] leading-relaxed">
            Only you can see, edit, and access this realm. Hidden from search and explore.
          </p>

          <ul className="mt-3.5 space-y-1.5 border-t border-white/[0.06] pt-3 text-[11px] text-[#8c91a0]">
            <li className="flex items-center gap-2">
              <Shield className="h-3 w-3 text-[#54d8e4]" />
              <span>Restricted to your account only</span>
            </li>
            <li className="flex items-center gap-2">
              <Lock className="h-3 w-3 text-[#b6a0ff]" />
              <span>Can be switched to Public anytime</span>
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}

export default VisibilitySelector;

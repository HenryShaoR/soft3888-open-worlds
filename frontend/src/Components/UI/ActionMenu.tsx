import { useState, useRef, useEffect, type ReactNode } from "react";
import { MoreVertical } from "lucide-react";

export interface ActionMenuItem {
  label: string;
  icon?: ReactNode;
  onClick: () => void;
  variant?: "default" | "danger";
  disabled?: boolean;
}

export interface ActionMenuProps {
  items: ActionMenuItem[];
  className?: string;
  buttonClassName?: string;
  menuClassName?: string;
  ariaLabel?: string;
}

export function ActionMenu({
  items,
  className = "",
  buttonClassName = "",
  menuClassName = "",
  ariaLabel = "More actions",
}: ActionMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  if (!items || items.length === 0) {
    return null;
  }

  return (
    <div ref={containerRef} className={`relative inline-block ${className}`.trim()}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label={ariaLabel}
        aria-expanded={isOpen}
        title={ariaLabel}
        className={`inline-flex h-[30px] w-[30px] items-center justify-center rounded-xl border border-white/10 bg-black/40 text-[#c7c5d4] backdrop-blur-md transition-all hover:bg-white/[0.08] hover:text-white cursor-pointer ${
          isOpen ? "bg-white/[0.1] text-white border-white/20 shadow-md" : ""
        } ${buttonClassName}`.trim()}
      >
        <MoreVertical className="h-4 w-4" />
      </button>

      {isOpen && (
        <div
          role="menu"
          aria-orientation="vertical"
          className={`absolute right-0 top-full mt-1.5 z-40 min-w-[170px] rounded-2xl border border-white/10 bg-[#121622]/95 p-1.5 shadow-2xl backdrop-blur-xl animate-in fade-in zoom-in-95 duration-100 ${menuClassName}`.trim()}
        >
          {items.map((item) => {
            const isDanger = item.variant === "danger";
            return (
              <button
                key={item.label}
                role="menuitem"
                type="button"
                disabled={item.disabled}
                onClick={() => {
                  setIsOpen(false);
                  item.onClick();
                }}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  isDanger
                    ? "text-rose-300 hover:bg-rose-500/15 hover:text-rose-200"
                    : "text-[#d6d9e3] hover:bg-white/[0.08] hover:text-white"
                }`}
              >
                {item.icon && (
                  <span className={`shrink-0 ${isDanger ? "text-rose-400" : "text-[#a6aaba]"}`}>
                    {item.icon}
                  </span>
                )}
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default ActionMenu;

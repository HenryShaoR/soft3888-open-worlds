import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  maxWidth?: "sm" | "md" | "lg" | "xl" | "2xl" | "3xl" | "4xl" | "5xl";
  showCloseButton?: boolean;
  zIndex?: string;
}

export function Modal({
  isOpen,
  onClose,
  title,
  description,
  children,
  maxWidth = "lg",
  showCloseButton = true,
  zIndex = "z-50",
}: ModalProps) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    };
    if (isOpen) {
      document.body.style.overflow = "hidden";
      window.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.body.style.overflow = "unset";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const maxWidthClasses = {
    sm: "max-w-sm",
    md: "max-w-md",
    lg: "max-w-lg",
    xl: "max-w-xl",
    "2xl": "max-w-2xl",
    "3xl": "max-w-3xl",
    "4xl": "max-w-4xl",
    "5xl": "max-w-5xl",
  }[maxWidth];

  return createPortal(
    <div className={`fixed inset-0 ${zIndex} overflow-y-auto bg-black/80 backdrop-blur-md transition-all`}>
      {/* Centering wrapper allowing page / overlay scroll */}
      <div className="flex min-h-full items-center justify-center p-3 sm:p-6 text-center">
        {/* Click outside backdrop layer */}
        <div
          className="fixed inset-0 -z-10"
          onClick={onClose}
          aria-hidden="true"
        />

        {/* Modal Dialog Box */}
        <div
          role="dialog"
          aria-modal="true"
          className={`relative my-auto w-full ${maxWidthClasses} flex flex-col max-h-[88vh] overflow-hidden rounded-2xl border border-white/[0.12] bg-[#121620] shadow-[0_24px_80px_rgba(0,0,0,0.75)] text-left z-10 animate-scaleUp`}
        >
          {/* Subtle top glow */}
          <div className="pointer-events-none absolute -left-20 -top-20 h-48 w-48 rounded-full bg-[#8a52ff]/15 blur-3xl" />
          <div className="pointer-events-none absolute -right-20 -bottom-20 h-48 w-48 rounded-full bg-[#00b4d8]/15 blur-3xl" />

          {(title || showCloseButton) && (
            <div className="flex shrink-0 items-start justify-between border-b border-white/[0.08] px-6 py-4.5">
              <div>
                {title && (
                  <h3 className="text-lg font-bold tracking-tight text-white">
                    {title}
                  </h3>
                )}
                {description && (
                  <p className="mt-1 text-xs text-[#9599a6]">{description}</p>
                )}
              </div>
              {showCloseButton && (
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg p-1.5 text-[#8a8d9a] hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer"
                  aria-label="Close dialog"
                >
                  <X className="h-5 w-5" />
                </button>
              )}
            </div>
          )}

          {/* Modal Scrollable Body */}
          <div className="overflow-y-auto flex-1 min-h-0 p-5 sm:p-6 overscroll-contain">
            {children}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

export default Modal;

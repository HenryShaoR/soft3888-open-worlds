import React from "react";
import { BaseToastComponent } from "./BaseToastComponent.tsx";

export class WarningToast extends BaseToastComponent {
  get typeStyles(): string {
    return "border-amber-500/40 bg-[#2b1f11]/95 text-amber-100 shadow-[0_10px_35px_rgba(245,158,11,0.3),0_0_20px_rgba(245,158,11,0.15)]";
  }

  renderIcon(): React.ReactNode {
    return (
      <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-amber-400/40 bg-amber-500/30 text-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.4)]">
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
        </svg>
      </div>
    );
  }
}

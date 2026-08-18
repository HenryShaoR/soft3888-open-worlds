import React from "react";
import { BaseToastComponent } from "./BaseToastComponent.tsx";

export class SuccessToast extends BaseToastComponent {
  get typeStyles(): string {
    return "border-emerald-500/40 bg-[#11241a]/95 text-emerald-100 shadow-[0_10px_35px_rgba(16,185,129,0.3),0_0_20px_rgba(16,185,129,0.15)]";
  }

  renderIcon(): React.ReactNode {
    return (
      <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-emerald-400/40 bg-emerald-500/30 text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.4)]">
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
        </svg>
      </div>
    );
  }
}

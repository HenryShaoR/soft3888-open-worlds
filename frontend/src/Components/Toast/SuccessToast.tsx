import React from "react";
import { BaseToastComponent } from "./BaseToastComponent.tsx";

export class SuccessToast extends BaseToastComponent {
  get typeStyles(): string {
    return "border-emerald-500/40 bg-emerald-950/95 text-emerald-100 shadow-xl shadow-emerald-950/50";
  }

  renderIcon(): React.ReactNode {
    return (
      <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-emerald-400/40 bg-emerald-500/30 text-emerald-300 shadow-md shadow-emerald-500/40">
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
        </svg>
      </div>
    );
  }
}

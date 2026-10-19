import React from "react";
import { BaseToastComponent } from "./BaseToastComponent.tsx";

export class ErrorToast extends BaseToastComponent {
  get typeStyles(): string {
    return "border-rose-500/40 bg-rose-950/95 text-rose-100 shadow-xl shadow-rose-950/50";
  }

  renderIcon(): React.ReactNode {
    return (
      <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-rose-400/40 bg-rose-500/30 text-rose-300 shadow-md shadow-rose-500/40">
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </div>
    );
  }
}

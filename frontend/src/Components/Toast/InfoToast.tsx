import React from "react";
import { BaseToastComponent } from "./BaseToastComponent.tsx";

export class InfoToast extends BaseToastComponent {
  get typeStyles(): string {
    return "border-purple-500/40 bg-[#1f1738]/95 text-purple-100 shadow-[0_10px_35px_rgba(157,120,255,0.3),0_0_20px_rgba(157,120,255,0.15)]";
  }

  renderIcon(): React.ReactNode {
    return (
      <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-purple-400/40 bg-purple-500/30 text-purple-300 shadow-[0_0_12px_rgba(157,120,255,0.4)]">
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
          <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      </div>
    );
  }
}

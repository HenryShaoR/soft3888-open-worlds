import React from "react";
import { BaseToastComponent } from "./BaseToastComponent.tsx";

export class InfoToast extends BaseToastComponent {
  get typeStyles(): string {
    return "border-brand-primary/40 bg-brand-950/95 text-brand-100 shadow-xl shadow-brand-950/50";
  }

  renderIcon(): React.ReactNode {
    return (
      <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-brand-primary/40 bg-brand-primary/30 text-brand-200 shadow-md shadow-brand-primary/40">
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
          <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      </div>
    );
  }
}

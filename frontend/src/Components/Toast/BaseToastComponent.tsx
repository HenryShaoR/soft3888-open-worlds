import React, { Component } from "react";
import type { ToastType } from "../../Context/ToastContext.tsx";

export interface ToastData {
  id: string;
  message: string;
  type: ToastType;
}

export interface ToastProps {
  toast: ToastData;
  onClose: (id: string) => void;
}

export abstract class BaseToastComponent extends Component<ToastProps> {
  abstract get typeStyles(): string;
  abstract renderIcon(): React.ReactNode;

  render() {
    const { toast, onClose } = this.props;

    return (
      <div
        role="status"
        aria-live="polite"
        className={`pointer-events-auto flex w-full items-center justify-between gap-3.5 rounded-2xl border px-5 py-3.5 backdrop-blur-xl transition-all duration-300 transform translate-y-0 ${this.typeStyles}`}
      >
        <div className="flex items-center gap-3.5">
          {this.renderIcon()}
          <span className="text-sm font-medium tracking-wide">
            {toast.message}
          </span>
        </div>

        <button
          onClick={() => onClose(toast.id)}
          className="ml-2 rounded-lg p-1 text-white/60 transition hover:bg-white/10 hover:text-white"
          aria-label="Close notification"
        >
          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
    );
  }
}

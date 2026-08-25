import React, { useState, useCallback, useRef } from "react";
import { ToastItem } from "../../Components/Toast/ToastItem";
import {
  ToastContext,
  type Toast,
  type ToastType,
} from "./toastContextInstance";

export type { Toast, ToastType, ToastContextType } from "./toastContextInstance";

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const durationsRef = useRef<Map<string, number>>(new Map());

  const removeToast = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    durationsRef.current.delete(id);
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  }, []);

  const pauseToast = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (!timer) return;

    clearTimeout(timer);
    timersRef.current.delete(id);
  }, []);

  const resumeToast = useCallback(
    (id: string) => {
      if (timersRef.current.has(id)) return;

      const duration = durationsRef.current.get(id);
      if (!duration) return;

      const timer = setTimeout(() => {
        removeToast(id);
      }, duration);

      timersRef.current.set(id, timer);
    },
    [removeToast],
  );

  const showToast = useCallback(
    (
      message: string,
      type: ToastType = "success",
      duration: number = 3000,
      action?: Toast["action"],
    ) => {
      const id = crypto.randomUUID();
      const newToast: Toast = { id, message, type, action };

      setToasts((prev) => [...prev, newToast]);
      durationsRef.current.set(id, duration);

      const timer = setTimeout(() => {
        removeToast(id);
      }, duration);

      timersRef.current.set(id, timer);
    },
    [removeToast]
  );

  return (
    <ToastContext.Provider value={{ showToast, removeToast }}>
      {children}
      <div
        role="region"
        aria-label="Notifications"
        className="pointer-events-none fixed bottom-12 right-12 z-50 flex w-[380px] max-w-[calc(100vw-3rem)] flex-col gap-2.5"
      >
        {toasts.map((toast) => (
          <ToastItem
            key={toast.id}
            toast={toast}
            onClose={removeToast}
            onPause={pauseToast}
            onResume={resumeToast}
          />
        ))}
      </div>
    </ToastContext.Provider>
  );
};

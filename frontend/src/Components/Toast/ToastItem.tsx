import React from "react";
import type { ToastProps } from "./BaseToastComponent.tsx";
import { SuccessToast } from "./SuccessToast.tsx";
import { ErrorToast } from "./ErrorToast.tsx";
import { WarningToast } from "./WarningToast.tsx";
import { InfoToast } from "./InfoToast.tsx";

export const ToastItem: React.FC<ToastProps> = (props) => {
  switch (props.toast.type) {
    case "success":
      return <SuccessToast {...props} />;
    case "error":
      return <ErrorToast {...props} />;
    case "warning":
      return <WarningToast {...props} />;
    case "info":
    default:
      return <InfoToast {...props} />;
  }
};

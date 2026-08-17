import React from "react";
import type { ToastProps } from "./BaseToastComponent";
import { SuccessToast } from "./SuccessToast";
import { ErrorToast } from "./ErrorToast";
import { WarningToast } from "./WarningToast";
import { InfoToast } from "./InfoToast";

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

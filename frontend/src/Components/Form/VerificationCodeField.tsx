import { useEffect, useState } from "react";
import { useToast } from "../../Context";
import { authFieldClassName } from "../Layout";

type VerificationCodeFieldProps = {
  code: string;
  setCode: (code: string) => void;
  email: string;
  purpose: "register" | "reset";
  disabled?: boolean;
};

const VerificationCodeField = ({
  code,
  setCode,
  email,
  purpose,
  disabled = false,
}: VerificationCodeFieldProps) => {
  const { showToast } = useToast();
  const [sendingCode, setSendingCode] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) {
      return;
    }

    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const handleSendCode = async () => {
    const trimmedEmail = email.trim();

    if (!trimmedEmail.includes("@")) {
      showToast("Enter your email first.", "error");
      return;
    }

    setSendingCode(true);

    const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

    try {
      const response = await fetch(`${API_URL}/send-code`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify({ email: trimmedEmail, purpose }),
      });

      const data = await response.json();

      if (!response.ok) {
        if (response.status === 409 && data.field === "email") {
          showToast("This email is already registered", "error");
          return;
        }

        if (response.status === 429) {
          setCooldown(data.retry_after || 60);
          showToast(data.message || "Please wait before requesting another code.", "error");
          return;
        }

        showToast(data.message || "Could not send the code.", "error");
        return;
      }

      setCooldown(data.cooldown || 60);
      showToast("Verification Code Sent", "success");
    } catch (error) {
      console.error("Send code request failed:", error);
      showToast("Could not send the code.", "error");
    } finally {
      setSendingCode(false);
    }
  };


  return (
    <div className="relative">
      <input
        id="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        required
        disabled={disabled}
        maxLength={6}
        value={code}
        onChange={(event) => {
          setCode(event.target.value.replace(/\D/g, ""));
        }}
        placeholder="6-digit code"
        className={`${authFieldClassName} pr-28 tracking-[0.3em] placeholder:tracking-normal`}
      />
      <button
        type="button"
        onClick={handleSendCode}
        disabled={sendingCode || cooldown > 0 || disabled}
        className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-medium text-text-muted transition hover:text-text-primary cursor-pointer disabled:cursor-not-allowed disabled:text-text-subtle disabled:hover:text-text-subtle"
      >
        {sendingCode ? "Sending…" : cooldown > 0 ? `Resend in ${cooldown}s` : "Send code"}
      </button>
    </div>
  );
};

export default VerificationCodeField;

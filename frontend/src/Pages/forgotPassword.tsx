import { useEffect, useState, type SubmitEventHandler } from "react";

import AuthLayout, {
  authButtonClassName,
  authFieldClassName,
  authFieldErrorClassName,
  authLabelClassName,
} from "../Components/AuthLayout";
import {
  PASSWORD_HINT,
  PASSWORD_MIN_LENGTH,
  validatePassword,
} from "../utils/password";

// Both steps live on /forgot-password; only this state decides what is shown.
type Step = "identify" | "choose-password";

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<Step>("identify");

  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState("");
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState("");
  const [codeNotice, setCodeNotice] = useState("");
  const [password, setPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [sendingCode, setSendingCode] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  // tick the resend cooldown down to zero
  useEffect(() => {
    if (cooldown <= 0) {
      return;
    }

    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const backToIdentify = (message: string) => {
    setStep("identify");
    setCodeNotice("");
    setCodeError(message);
  };

  const handleSendCode = async () => {
    const trimmedEmail = email.trim();

    if (!trimmedEmail.includes("@")) {
      setEmailError("Enter your email first.");
      return;
    }

    setSendingCode(true);
    setEmailError("");
    setCodeError("");
    setCodeNotice("");
    setError("");

    const API_URL = import.meta.env.VITE_API_URL;

    try {
      const response = await fetch(`${API_URL}/send-code`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify({ email: trimmedEmail, purpose: "reset" }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (response.status === 429) {
          setCooldown(data.retry_after || 60);
          setCodeError(data.message || "Please wait before requesting another code.");
          return;
        }

        setError(data.message || "Could not send the code.");
        return;
      }

      setCooldown(data.cooldown || 60);
      // Deliberately non-committal: the server will not say whether the
      // address has an account, so neither can we.
      setCodeNotice(
        `If ${trimmedEmail} has an account, a code is on its way. It expires in 5 minutes.`,
      );
    } catch (error) {
      console.error("Send code request failed:", error);
      setError("Could not reach the server.");
    } finally {
      setSendingCode(false);
    }
  };

  const handleVerify: SubmitEventHandler<HTMLFormElement> = async (event) => {
    event.preventDefault();

    const trimmedEmail = email.trim();

    if (!trimmedEmail.includes("@")) {
      setEmailError("Email must contain @.");
      setError("");
      return;
    }

    if (!code.trim()) {
      setEmailError("");
      setCodeError("Enter the code we emailed you.");
      setError("");
      return;
    }

    setEmailError("");
    setCodeError("");
    setError("");
    setPending(true);

    const API_URL = import.meta.env.VITE_API_URL;

    try {
      const response = await fetch(`${API_URL}/verify-code`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify({
          email: trimmedEmail,
          code: code.trim(),
          purpose: "reset",
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setCodeError(data.message || "This code is invalid or has expired.");
        setCodeNotice("");
        return;
      }

      setStep("choose-password");
    } catch (error) {
      console.error("Verify code request failed:", error);
      setError("Could not reach the server.");
    } finally {
      setPending(false);
    }
  };

  const handleReset: SubmitEventHandler<HTMLFormElement> = async (event) => {
    event.preventDefault();

    const passwordProblem = validatePassword(password);
    if (passwordProblem) {
      setError("");
      setPasswordError(passwordProblem);
      return;
    }

    if (password !== confirmPassword) {
      setError("");
      setPasswordError("The two passwords do not match.");
      return;
    }

    setPasswordError("");
    setError("");
    setPending(true);

    const API_URL = import.meta.env.VITE_API_URL;

    try {
      const response = await fetch(`${API_URL}/reset-password`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify({
          email: email.trim(),
          code: code.trim(),
          password,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (data.field === "password") {
          setPasswordError(data.message || "Password does not meet the requirements.");
          return;
        }

        if (data.field === "code") {
          // The code lapsed between the two steps, so start over
          backToIdentify(data.message || "This code is invalid or has expired.");
          return;
        }

        setError(data.message || "Could not reset your password.");
        return;
      }

      setDone(true);
    } catch (error) {
      console.error("Reset password request failed:", error);
      setError("Could not reach the server.");
    } finally {
      setPending(false);
    }
  };

  if (done) {
    return (
      <AuthLayout
        title="Password updated"
        subtitle="Your new password is saved. Sign in to get back to your worlds."
      >
        <a href="/login" className={`${authButtonClassName} block text-center`}>
          Sign in
        </a>
      </AuthLayout>
    );
  }

  const generalError = error && (
    <p className="rounded-xl border border-red-300/20 bg-red-500/10 px-4 py-3 text-sm text-red-100">
      {error}
    </p>
  );

  if (step === "choose-password") {
    return (
      <AuthLayout
        title="Choose a new password"
        subtitle={`Verified ${email.trim()}. Pick a password you have not used before.`}
        footer={
          <>
            Wrong email?{" "}
            <button
              type="button"
              onClick={() => backToIdentify("")}
              className="font-medium text-[#bbb3ca] transition hover:text-white"
            >
              Start over
            </button>
          </>
        }
      >
        <form onSubmit={handleReset} className="space-y-5">
          <div>
            <label htmlFor="password" className={authLabelClassName}>
              NEW PASSWORD
            </label>

            <div className="relative">
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                required
                autoFocus
                minLength={PASSWORD_MIN_LENGTH}
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  setPasswordError("");
                  setError("");
                }}
                placeholder="Create a password"
                className={`${
                  passwordError ? authFieldErrorClassName : authFieldClassName
                } pr-16`}
              />

              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-medium text-[#888591] transition hover:text-[#c6c1cf]"
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>

            {passwordError ? (
              <p className="mt-2 text-sm text-red-100">{passwordError}</p>
            ) : (
              <p className="mt-2 text-sm text-[#6f6d77]">{PASSWORD_HINT}</p>
            )}
          </div>

          <div>
            <label htmlFor="confirmPassword" className={authLabelClassName}>
              REPEAT PASSWORD
            </label>

            <input
              id="confirmPassword"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              required
              value={confirmPassword}
              onChange={(event) => {
                setConfirmPassword(event.target.value);
                setPasswordError("");
                setError("");
              }}
              placeholder="Repeat your password"
              className={authFieldClassName}
            />
          </div>

          {generalError}

          <button type="submit" disabled={pending} className={authButtonClassName}>
            {pending ? "Saving…" : "Reset password"}
          </button>
        </form>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Forgot your password?"
      subtitle="If your email has an account, we will send it a 6-digit code. Enter it to confirm it is you."
      footer={
        <>
          Remembered it?{" "}
          <a
            href="/login"
            className="font-medium text-[#bbb3ca] transition hover:text-white"
          >
            Sign in
          </a>
        </>
      }
    >
      <form onSubmit={handleVerify} className="space-y-5">
        <div>
          <label htmlFor="email" className={authLabelClassName}>
            EMAIL
          </label>

          <input
            id="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setEmailError("");
            }}
            placeholder="creator@example.com"
            className={emailError ? authFieldErrorClassName : authFieldClassName}
          />

          {emailError && (
            <p className="mt-2 text-sm text-red-100">{emailError}</p>
          )}
        </div>

        <div>
          <label htmlFor="code" className={authLabelClassName}>
            VERIFICATION CODE
          </label>

          <div className="relative">
            <input
              id="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              maxLength={6}
              value={code}
              onChange={(event) => {
                setCode(event.target.value.replace(/\D/g, ""));
                setCodeError("");
              }}
              placeholder="6-digit code"
              className={`${
                codeError ? authFieldErrorClassName : authFieldClassName
              } pr-32 tracking-[0.3em] placeholder:tracking-normal`}
            />

            <button
              type="button"
              onClick={handleSendCode}
              disabled={sendingCode || cooldown > 0}
              className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-medium text-[#888591] transition hover:text-[#c6c1cf] disabled:cursor-not-allowed disabled:text-[#5c5a64] disabled:hover:text-[#5c5a64]"
            >
              {sendingCode ? "Sending…" : cooldown > 0 ? `Resend in ${cooldown}s` : "Send code"}
            </button>
          </div>

          {codeError && <p className="mt-2 text-sm text-red-100">{codeError}</p>}
          {!codeError && codeNotice && (
            <p className="mt-2 text-sm text-[#96939f]">{codeNotice}</p>
          )}
        </div>

        {generalError}

        <button type="submit" disabled={pending} className={authButtonClassName}>
          {pending ? "Verifying…" : "Verify"}
        </button>
      </form>
    </AuthLayout>
  );
}

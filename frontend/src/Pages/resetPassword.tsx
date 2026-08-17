import { useState, type SubmitEventHandler } from "react";
import { useSearchParams } from "react-router-dom";

import AuthLayout, {
  authButtonClassName,
  authFieldClassName,
  authLabelClassName,
} from "../Components/AuthLayout";

// Keep in step with MIN_PASSWORD_LENGTH in backend/utils/password_reset.py
const MIN_PASSWORD_LENGTH = 8;

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") ?? "";

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  const handleSubmit: SubmitEventHandler<HTMLFormElement> = async (event) => {
    event.preventDefault();

    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }

    if (password !== confirmPassword) {
      setError("The two passwords do not match.");
      return;
    }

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
        body: JSON.stringify({ token, password }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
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

  if (!token) {
    return (
      <AuthLayout
        title="This link is not valid"
        subtitle="The reset link is missing its token. Request a new one and try again."
      >
        <a
          href="/forgot-password"
          className={`${authButtonClassName} block text-center`}
        >
          Request a new link
        </a>
      </AuthLayout>
    );
  }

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

  return (
    <AuthLayout
      title="Choose a new password"
      subtitle={`At least ${MIN_PASSWORD_LENGTH} characters. This link can only be used once.`}
      footer={
        <>
          Changed your mind?{" "}
          <a
            href="/login"
            className="font-medium text-[#bbb3ca] transition hover:text-white"
          >
            Back to sign in
          </a>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5">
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
              minLength={MIN_PASSWORD_LENGTH}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                setError("");
              }}
              placeholder="Create a password"
              className={`${authFieldClassName} pr-16`}
            />

            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-medium text-[#888591] transition hover:text-[#c6c1cf]"
            >
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>
        </div>

        <div>
          <label htmlFor="confirmPassword" className={authLabelClassName}>
            CONFIRM PASSWORD
          </label>

          <input
            id="confirmPassword"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            required
            value={confirmPassword}
            onChange={(event) => {
              setConfirmPassword(event.target.value);
              setError("");
            }}
            placeholder="Repeat your password"
            className={authFieldClassName}
          />
        </div>

        {error && (
          <p className="rounded-xl border border-red-300/20 bg-red-500/10 px-4 py-3 text-sm text-red-100">
            {error}
          </p>
        )}

        <button type="submit" disabled={pending} className={authButtonClassName}>
          {pending ? "Saving…" : "Reset password"}
        </button>
      </form>
    </AuthLayout>
  );
}

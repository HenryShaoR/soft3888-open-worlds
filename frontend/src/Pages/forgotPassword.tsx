import { useState, type SubmitEventHandler } from "react";

import AuthLayout, {
  authButtonClassName,
  authFieldClassName,
  authFieldErrorClassName,
  authLabelClassName,
} from "../Components/AuthLayout";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [notice, setNotice] = useState("");

  const handleSubmit: SubmitEventHandler<HTMLFormElement> = async (event) => {
    event.preventDefault();

    const trimmedEmail = email.trim();

    if (!trimmedEmail.includes("@")) {
      setEmailError("Email must contain @.");
      setError("");
      return;
    }

    setEmailError("");
    setError("");
    setPending(true);

    const API_URL = import.meta.env.VITE_API_URL;

    try {
      const response = await fetch(`${API_URL}/forgot-password`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify({ email: trimmedEmail }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (response.status === 404 && data.field === "email") {
          setEmailError(data.message || "This email is not registered");
          return;
        }

        setError(data.message || "Could not send the reset link.");
        return;
      }

      setNotice(data.message || "A reset link is on its way.");
      setSent(true);
    } catch (error) {
      console.error("Forgot password request failed:", error);
      setError("Could not reach the server.");
    } finally {
      setPending(false);
    }
  };

  if (sent) {
    return (
      <AuthLayout
        title="Check your inbox"
        subtitle={`${notice} We sent it to ${email.trim()}, and the link expires in 30 minutes.`}
        footer={
          <>
            Wrong email?{" "}
            <button
              type="button"
              onClick={() => setSent(false)}
              className="font-medium text-[#bbb3ca] transition hover:text-white"
            >
              Try another one
            </button>
          </>
        }
      >
        <a href="/login" className={`${authButtonClassName} block text-center`}>
          Back to sign in
        </a>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Forgot your password?"
      subtitle="Enter your email and we will send you a link to choose a new one."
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
      <form onSubmit={handleSubmit} className="space-y-5">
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

        {error && (
          <p className="rounded-xl border border-red-300/20 bg-red-500/10 px-4 py-3 text-sm text-red-100">
            {error}
          </p>
        )}

        <button type="submit" disabled={pending} className={authButtonClassName}>
          {pending ? "Sending…" : "Send reset link"}
        </button>
      </form>
    </AuthLayout>
  );
}

import { useState, type SubmitEventHandler } from "react";

import AuthLayout, {
  authButtonClassName,
  authFieldClassName,
  authFieldErrorClassName,
  authLabelClassName,
} from "../Components/Layout/AuthLayout";
import { validatePassword } from "../utils/password";
import PasswordField from "../Components/Form/PasswordField";
import PasswordSubmitButton from "../Components/Form/PasswordSubmitButton";
import { useToast } from "../Context";
import { useNavigate } from "react-router-dom";
import Spinner from "../Components/UI/Spinner";
import VerificationCodeField from "../Components/Form/VerificationCodeField";

// Both steps live on /forgot-password; only this state decides what is shown.
type Step = "identify" | "choose-password";

export default function ForgotPasswordPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [step, setStep] = useState<Step>("identify");

  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  const backToIdentify = () => {
    setStep("identify");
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
      showToast("Enter the code we emailed you.", "error");
      setError("");
      return;
    }

    setEmailError("");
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
        showToast(data.message || "This code is invalid or has expired.", "error");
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
          showToast(data.message || "This code is invalid or has expired.", "error")
          backToIdentify();
          return;
        }

        setError(data.message || "Could not reset your password.");
        return;
      }

      showToast("Your new password is saved", "success");
      navigate("/login")
    } catch (error) {
      console.error("Reset password request failed:", error);
      setError("Could not reach the server.");
    } finally {
      setPending(false);
    }
  };

  const generalError = error && (
    <p className="rounded-xl border border-red-300/20 bg-red-500/10 px-4 py-3 text-sm text-red-100">
      {error}
    </p>
  );

  if (step === "choose-password") {
    return (
      <AuthLayout
        heading={(
          <h1 className="max-w-2xl text-4xl font-bold leading-tight tracking-tight text-text-primary xl:text-5xl">
            Your worlds{" "}
            <span className="bg-gradient-to-r from-brand-primary via-brand-300 to-cyan-400 bg-clip-text text-transparent">
              are still here.
            </span>
          </h1>)}
        subheading="Nothing is lost. Set a new password and pick up where you left off."
        title="Choose a new password"
        subtitle="Pick a password you have not used before."
        footer={
          <>
            Wrong email?{" "}
            <button
              type="button"
              onClick={() => backToIdentify()}
              className="font-medium text-text-muted transition hover:text-white cursor-pointer"
            >
              Start over
            </button>
          </>
        }
      >
        <form onSubmit={handleReset} className="space-y-5">
          <PasswordField
            id="password"
            label="NEW PASSWORD"
            value={password}
            onChange={(value) => {
              setPassword(value);
              setPasswordError("");
              setError("");
            }}
            error={passwordError}
            autoFocus
          />

          <PasswordField
            id="confirmPassword"
            label="REPEAT PASSWORD"
            placeholder="Repeat your password"
            value={confirmPassword}
            onChange={(value) => {
              setConfirmPassword(value);
              setPasswordError("");
              setError("");
            }}
            showRequirements={false}
          />

          {generalError}

          <PasswordSubmitButton
            password={password}
            passwordInputId="password"
            submitting={pending}
          >
            Reset password
          </PasswordSubmitButton>
        </form>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      heading={(
        <h1 className="max-w-2xl text-4xl font-bold leading-tight tracking-tight text-text-primary xl:text-5xl">
          Your worlds{" "}
          <span className="bg-gradient-to-r from-brand-primary via-brand-300 to-cyan-400 bg-clip-text text-transparent">
            are still here.
          </span>
        </h1>)}
      subheading="Nothing is lost. Set a new password and pick up where you left off."
      title="Forgot your password?"
      subtitle="We will send it a 6-digit code. Enter it to confirm it is you."
      footer={
        <>
          Remembered it?{" "}
          <a
            href="/login"
            className="font-medium text-text-muted transition hover:text-white"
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

          <VerificationCodeField
            code={code}
            setCode={setCode}
            email={email}
            purpose="reset"
            disabled={pending}
          />
        </div>

        {generalError}

        <button type="submit" disabled={pending} className={authButtonClassName}>
          {pending ? <Spinner /> : "Verify"}
        </button>
      </form>
    </AuthLayout>
  );
}

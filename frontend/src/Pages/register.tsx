import { useState, type SubmitEventHandler } from "react";
import { useNavigate } from "react-router-dom";
import { useToast } from "../Context";

import { validatePassword } from "../utils/password";
import PasswordField from "../Components/Form/PasswordField";
import PasswordSubmitButton from "../Components/Form/PasswordSubmitButton";
import VerificationCodeField from "../Components/Form/VerificationCodeField";
import { authFieldClassName, authFieldErrorClassName, AuthLayout } from "../Components/Layout";

// user name can only contain letters, numbers, - and _
const usernamePattern = /^[A-Za-z0-9_-]+$/;

export default function RegisterPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [usernameError, setUsernameError] = useState("");
  const [emailError, setEmailError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [code, setCode] = useState("");
  const [registering, setRegistering] = useState(false);

  const handleRegister: SubmitEventHandler<HTMLFormElement> = async (event) => {
    event.preventDefault();

    const trimmedUsername = username.trim();
    const trimmedEmail = email.trim();
    const finalUsername = trimmedUsername || trimmedEmail;

    if (trimmedUsername && !usernamePattern.test(trimmedUsername)) {
      setUsernameError("Username can only use letters, numbers, - and _.");
      setError("");
      setEmailError("");
      return;
    }

    if (!trimmedEmail.includes("@")) {
      setUsernameError("");
      setError("");
      setEmailError("Email must contain @.");
      return;
    }

    const passwordProblem = validatePassword(password);
    if (passwordProblem) {
      setUsernameError("");
      setError("");
      setEmailError("");
      setPasswordError(passwordProblem);
      return;
    }

    if (!code.trim()) {
      setUsernameError("");
      setError("");
      setEmailError("");
      setPasswordError("");
      showToast("Enter the code we emailed you.", "error");
      return;
    }

    setUsernameError("");
    setError("");
    setEmailError("");
    setPasswordError("");
    setRegistering(true);

    const API_URL = import.meta.env.VITE_API_URL;
    const payload = {
      username: finalUsername,
      email: trimmedEmail,
      password,
      code: code.trim(),
    };

    try {
      const response = await fetch(`${API_URL}/register`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify(payload),
      });

      const data = await response
        .json()
        .catch(() => ({ message: "Registration failed." }));

      if (!response.ok) {
        if (response.status === 409 && data.field === "email") {
          setEmailError("This email is already registered");
          setUsernameError("");
          setError("");
          return;
        }

        if (response.status === 409 && data.field === "username") {
          setUsernameError("Username is taken");
          setEmailError("");
          setError("");
          return;
        }

        if (response.status === 400 && data.field === "password") {
          setPasswordError(data.message || "Password does not meet the requirements.");
          setError("");
          return;
        }

        if (response.status === 400 && data.field === "code") {
          showToast("This code is invalid or has expired.", "error");
          setError("");
          return;
        }

        setError(data.message || "Registration failed.");
        return;
      }

      showToast("Account successfully created!", "success");
      navigate("/login");
    } catch (error) {
      console.error("Registration request failed:", error);
      setError("Registration request failed.");
    } finally {
      setRegistering(false);
    }
  };


  return (
    <AuthLayout
      heading={(
        <h1
          className="
                max-w-2xl
                text-4xl
                font-bold
                leading-tight
                tracking-tight
                text-text-primary
                xl:text-5xl
              "
        >
          Start building.{"\n"}
          <span
            className="
                  bg-gradient-to-r
                  from-brand-primary
                  via-brand-300
                  to-cyan-400
                  bg-clip-text
                  text-transparent
                "
          >
            Start creating.
          </span>
        </h1>
      )}
      subheading="Build, share, and remix interactive fictional worlds with the community — powered by version control, branching, and open collaboration."
      title="Create your account"
      subtitle="Save your worlds and start remixing with others."
      footer={
        <>
          Already have an account?{" "}
          <a className="font-medium text-text-muted transition hover:text-white" href="/login">
            Sign in
          </a>
        </>
      }
    >
      <form onSubmit={handleRegister} className="space-y-4">
        <div>
          <label htmlFor="username" className="mb-2 block text-xs font-medium tracking-wide text-text-muted">
            USERNAME
          </label>
          <input
            id="username"
            value={username}
            onChange={(event) => {
              setUsername(event.target.value);
              setUsernameError("");
            }}
            pattern="[A-Za-z0-9_-]+"
            placeholder="optional"
            className={usernameError ? authFieldErrorClassName : authFieldClassName}
          />
          {usernameError && (
            <p className="mt-2 text-sm text-red-100">
              {usernameError}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="email" className="mb-2 block text-xs font-medium tracking-wide text-text-muted">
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
            <p className="mt-2 text-sm text-red-100">
              {emailError}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="code" className="mb-2 block text-xs font-medium tracking-wide text-text-muted">
            VERIFICATION CODE
          </label>
          <VerificationCodeField
            code={code}
            setCode={setCode}
            email={email}
            purpose="register"
            disabled={registering}
          />
        </div>

        <PasswordField
          id="password"
          value={password}
          onChange={(value) => {
            setPassword(value);
            setPasswordError("");
          }}
          error={passwordError}
        />

        {error && (
          <p className="rounded-xl border border-red-300/20 bg-red-500/10 px-4 py-3 text-sm text-red-100">
            {error}
          </p>
        )}

        <PasswordSubmitButton
          password={password}
          passwordInputId="password"
          disabled={!email.trim() || !code.trim() || !password}
          submitting={registering}
        >
          Create account
        </PasswordSubmitButton>
      </form>
    </AuthLayout>
  );
}

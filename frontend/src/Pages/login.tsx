import { useState, type SubmitEventHandler } from "react";
import { useNavigate } from "react-router-dom";
import { useToast, useAuth } from "../Context";
import Spinner from "../Components/UI/Spinner";
import { authButtonClassName, authFieldClassName, AuthLayout } from "../Components/Layout";
import PasswordField from "../Components/Form/PasswordField";
import { UserRound } from "lucide-react";

export default function LoginPage() {
  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { setUserSession } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [isLoggingInGuest, setIsLoggingInGuest] = useState(false);

  const handleContinueAsGuest = async () => {
    setIsLoggingInGuest(true);

    try {
      const response = await fetch(`${API_URL}/login/guest`, {
        method: "POST",
        credentials: "include",
      });
      const data = await response.json();

      if (!response.ok || !data.authenticated || !data.user) {
        showToast("Unable to continue as guest", "error");
        return;
      }

      setUserSession(data.user);
      showToast("Continuing as guest", "success");
      navigate("/home");
    } catch (error) {
      console.error("Guest login request failed:", error);
      showToast("Guest login request failed", "error");
    } finally {
      setIsLoggingInGuest(false);
    }
  };

  const handleLogin: SubmitEventHandler<HTMLFormElement> = async (event) => {
    event.preventDefault();
    setIsLoggingIn(true);

    try {
      const response = await fetch(`${API_URL}/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify({
          email,
          password,
        }),
      });

      const data = await response.json();

      if (response.status === 401 || !data.authenticated) {
        showToast("Your email and password combination is incorrect", "error");
        return;
      }

      if (data.authenticated) {
        if (data.user) {
          setUserSession(data.user);
        }
        showToast("Logged in successfully!", "success");
        navigate("/home");
      }
    } catch (error) {
      console.error("Login request failed:", error);
      showToast("Login request failed", "error");
    } finally {
      setIsLoggingIn(false);
    }
  };


  return (
    <AuthLayout
      heading={(
        <h1 className="max-w-2xl text-4xl font-bold leading-tight tracking-tight text-text-primary xl:text-5xl">
          Create worlds.{" "}
          <span className="bg-gradient-to-r from-brand-primary via-brand-300 to-cyan-400 bg-clip-text text-transparent">
            Share ideas.
          </span>
          <br />
          Remix everything.
        </h1>
      )}
      subheading=""
      title="Return to your worlds"
      subtitle="Sign in and continue shaping your stories."
      footer={
        <>
          New to the archive?{" "}
          <a href="/register" className="font-medium text-text-muted transition hover:text-white">
            Create an account
          </a>
        </>
      }
    >
      <form onSubmit={handleLogin} className="space-y-5">
        {/* Email */}
        <div>
          <label
            htmlFor="email"
            className="mb-2 block text-xs font-medium tracking-wide text-text-muted"
          >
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
              setError("");
            }}
            placeholder="creator@example.com"
            className={authFieldClassName}
          />
        </div>

        {/* Password */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <label
              htmlFor="password"
              className="block text-xs font-medium tracking-wide text-text-muted"
            >
              PASSWORD
            </label>

            <a
              href="/forgot-password"
              className="
                        text-xs text-text-muted
                        transition
                        hover:text-text-primary
                      "
            >
              Forgot password?
            </a>
          </div>


          <PasswordField
            id="password"
            value={password}
            onChange={(value) => {
              setPassword(value);
              setError("");
            }}
            placeholder="Enter your password"
            autoFocus
            showRequirements={false}
            label=""
          />
        </div>

        {error && (
          <p className="rounded-xl border border-red-300/20 bg-red-500/10 px-4 py-3 text-sm text-red-100">
            {error}
          </p>
        )}

        {/* Sign in */}
        <button
          type="submit"
          className={authButtonClassName}
          disabled={isLoggingIn || isLoggingInGuest}
        >
          {isLoggingIn ? <Spinner /> : "Login"}
        </button>
      </form>

      {/* Divider */}
      <div className="my-7 flex items-center gap-4">
        <div className="h-px flex-1 bg-white/[0.07]" />

        <span className="text-xs uppercase tracking-widest text-text-subtle">
          or
        </span>

        <div className="h-px flex-1 bg-white/[0.07]" />
      </div>

      {/* Guest */}
      <button
        type="button"
        onClick={handleContinueAsGuest}
        className="
                  mt-3 flex w-full items-center justify-center gap-3
                  rounded-xl
                  border border-white/[0.08]
                  bg-white/[0.035]
                  px-4 py-3.5
                  text-sm font-medium text-text-secondary
                  transition
                  hover:bg-white/[0.07]
                  hover:text-white
                  cursor-pointer
                  disabled:opacity-45
                  disabled:cursor-not-allowed
                "
        disabled={isLoggingIn || isLoggingInGuest}
      >
        {isLoggingInGuest ?
          <Spinner /> :
          <>
            <UserRound className="h-4.5 w-4.5 shrink-0" />
            Continue as Guest
          </>
        }
      </button>
    </AuthLayout>
  );
}

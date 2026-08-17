import { useState, type SubmitEventHandler } from "react";
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useToast } from "../context/ToastContext";

// user name can only contain letters, numbers, - and _
const usernamePattern = /^[A-Za-z0-9_-]+$/;

// password must be 8+ characters with an uppercase, a lowercase and a digit
const PASSWORD_MIN_LENGTH = 8;

function validatePassword(password: string): string {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
  }
  if (!/[A-Z]/.test(password)) {
    return "Password must include an uppercase letter.";
  }
  if (!/[a-z]/.test(password)) {
    return "Password must include a lowercase letter.";
  }
  if (!/[0-9]/.test(password)) {
    return "Password must include a digit.";
  }
  return "";
}

export default function RegisterPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [usernameError, setUsernameError] = useState("");
  const [emailError, setEmailError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState("");
  const [codeNotice, setCodeNotice] = useState("");
  const [sendingCode, setSendingCode] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  // tick the resend cooldown down to zero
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
      setEmailError("Enter your email first.");
      return;
    }

    setSendingCode(true);
    setError("");
    setEmailError("");
    setCodeError("");
    setCodeNotice("");

    const API_URL = import.meta.env.VITE_API_URL;

    try {
      const response = await fetch(`${API_URL}/send-code`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify({ email: trimmedEmail }),
      });

      const data = await response.json();

      if (!response.ok) {
        if (response.status === 409 && data.field === "email") {
          setEmailError("This email is already registered");
          return;
        }

        if (response.status === 429) {
          setCooldown(data.retry_after || 60);
          setCodeError(data.message || "Please wait before requesting another code.");
          return;
        }

        setCodeError(data.message || "Could not send the code.");
        return;
      }

      setCooldown(data.cooldown || 60);
      setCodeNotice(`Code sent to ${trimmedEmail}. It expires in 5 minutes.`);
    } catch (error) {
      console.error("Send code request failed:", error);
      setCodeError("Could not send the code.");
    } finally {
      setSendingCode(false);
    }
  };

  const handleSubmit: SubmitEventHandler<HTMLFormElement> = async (event) => {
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
      setCodeError("Enter the code we emailed you.");
      return;
    }

    setUsernameError("");
    setError("");
    setEmailError("");
    setPasswordError("");
    setCodeError("");

    const API_URL = import.meta.env.VITE_API_URL;
    const payload = {
      username: finalUsername,
      email: trimmedEmail,
      password,
      phone: phone.trim() || null,
      first_name: firstName.trim() || null,
      last_name: lastName.trim() || null,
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
          setCodeError("This code is invalid or has expired.");
          setCodeNotice("");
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
    }
  };

  return (
    <main className="relative min-h-screen overflow-x-hidden bg-[#08090d] text-white">
      <div className="absolute inset-0">
        <div
          className="
            absolute inset-0
            bg-[radial-gradient(circle_at_18%_22%,rgba(81,67,123,0.30),transparent_32%),
                radial-gradient(circle_at_78%_64%,rgba(25,79,93,0.20),transparent_36%),
                radial-gradient(circle_at_55%_105%,rgba(116,69,57,0.18),transparent_38%),
                linear-gradient(135deg,#090a10_0%,#11101a_46%,#07090d_100%)]
          "
        />

        <div
          className="
            absolute left-[12%] top-[17%]
            h-56 w-56 rounded-full
            bg-[#aaa2c7]/10
            blur-3xl
            md:h-80 md:w-80
          "
        />

        <div
          className="
            absolute -bottom-24 -left-[5%]
            h-[48%] w-[65%]
            rotate-[-5deg]
            bg-[#030407]/70
            [clip-path:polygon(0_80%,12%_57%,23%_69%,38%_24%,53%_65%,65%_42%,79%_71%,100%_53%,100%_100%,0_100%)]
          "
        />

        <div
          className="
            absolute -bottom-28 right-[-8%]
            h-[46%] w-[64%]
            bg-[#05060a]/80
            [clip-path:polygon(0_63%,14%_42%,27%_68%,43%_32%,55%_56%,72%_23%,83%_50%,100%_38%,100%_100%,0_100%)]
          "
        />

        <div
          className="
            absolute inset-0
            bg-[radial-gradient(circle_at_center,transparent_20%,rgba(3,4,7,0.28)_68%,rgba(2,3,5,0.78)_100%)]
          "
        />
      </div>

      <div className="relative z-10 flex min-h-screen items-start px-6 py-10 lg:items-center lg:px-16 lg:py-12 xl:px-24">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-16">
          <div
            className="
              pointer-events-none absolute
              h-[580px] w-[580px]
              rounded-full
              bg-[#7d739a]/[0.065]
              blur-[90px]
            "
          />

          <div className="hidden w-full max-w-[680px] lg:block">
            <div className="mb-7 flex items-center gap-3">
              <img
                src="/src/assets/react.svg"
                alt="OpenWorld logo"
                className="h-10 w-10 object-contain"
              />

              <span className="text-[24px] font-semibold text-[#edf0f7]">
                OpenWorld
              </span>
            </div>

            <h1
              className="
                max-w-[650px]
                text-[40px]
                font-bold
                leading-[1.04]
                text-[#eef1f8]
                xl:text-[48px]
              "
            >
              Start building.{"\n"}
              <span
                className="
                  bg-gradient-to-r
                  from-[#9d78ff]
                  via-[#79a8f8]
                  to-[#51d6df]
                  bg-clip-text
                  text-transparent
                "
              >
                Start creating.
              </span>
            </h1>

            <p className="mt-4 max-w-[590px] text-[15px] leading-6 text-[#9299aa]">
              Build, share, and remix interactive fictional worlds with the community — powered by version control, branching, and open collaboration.
            </p>
          </div>

          <section
            className="
              relative w-full max-w-[480px]
              overflow-hidden
              rounded-[28px]
              border border-white/[0.09]
              bg-[#17171f]/75
              px-7 py-8
              shadow-[0_30px_100px_rgba(0,0,0,0.48)]
              backdrop-blur-2xl
              sm:px-10 sm:py-10
            "
          >
            <div
              className="
                pointer-events-none
                absolute -left-20 -top-24
                h-64 w-64
                rounded-full
                bg-[#9c8fbf]/[0.08]
                blur-3xl
              "
            />

            <div className="relative">
              <div className="mb-8 text-center">
                <h1 className="text-2xl font-medium text-[#f1eff5]">
                  Create your account
                </h1>

                <p className="mt-2 text-sm leading-6 text-[#96939f]">
                  Save your worlds and start remixing with others.
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label htmlFor="username" className="mb-2 block text-xs font-medium tracking-wide text-[#aaa7b0]">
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
                    className={`w-full rounded-xl border bg-white/[0.065] px-4 py-3.5 text-base text-[#efedf3] outline-none transition placeholder:text-[#6f6d77] hover:bg-white/[0.08] focus:bg-white/[0.09] focus:ring-4 ${
                      usernameError
                        ? "border-red-300/40 focus:border-red-300/50 focus:ring-red-400/[0.08]"
                        : "border-white/[0.08] focus:border-[#afa2c9]/40 focus:ring-[#9e91bd]/[0.07]"
                    }`}
                  />
                  {usernameError && (
                    <p className="mt-2 text-sm text-red-100">
                      {usernameError}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="email" className="mb-2 block text-xs font-medium tracking-wide text-[#aaa7b0]">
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
                    className={`w-full rounded-xl border bg-white/[0.065] px-4 py-3.5 text-base text-[#efedf3] outline-none transition placeholder:text-[#6f6d77] hover:bg-white/[0.08] focus:bg-white/[0.09] focus:ring-4 ${
                      emailError
                        ? "border-red-300/40 focus:border-red-300/50 focus:ring-red-400/[0.08]"
                        : "border-white/[0.08] focus:border-[#afa2c9]/40 focus:ring-[#9e91bd]/[0.07]"
                    }`}
                  />
                  {emailError && (
                    <p className="mt-2 text-sm text-red-100">
                      {emailError}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="password" className="mb-2 block text-xs font-medium tracking-wide text-[#aaa7b0]">
                    PASSWORD
                  </label>
                  <div className="relative">
                    <input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      required
                      value={password}
                      onChange={(event) => {
                        setPassword(event.target.value);
                        setPasswordError("");
                      }}
                      placeholder="Create a password"
                      className={`w-full rounded-xl border bg-white/[0.065] px-4 py-3.5 pr-16 text-base text-[#efedf3] outline-none transition placeholder:text-[#6f6d77] hover:bg-white/[0.08] focus:bg-white/[0.09] focus:ring-4 ${
                        passwordError
                          ? "border-red-300/40 focus:border-red-300/50 focus:ring-red-400/[0.08]"
                          : "border-white/[0.08] focus:border-[#afa2c9]/40 focus:ring-[#9e91bd]/[0.07]"
                      }`}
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
                    <p className="mt-2 text-sm text-red-100">
                      {passwordError}
                    </p>
                  ) : (
                    <p className="mt-2 text-sm text-[#6f6d77]">
                      At least 8 characters, with an uppercase, a lowercase and a digit.
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="code" className="mb-2 block text-xs font-medium tracking-wide text-[#aaa7b0]">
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
                      className={`w-full rounded-xl border bg-white/[0.065] px-4 py-3.5 pr-32 text-base tracking-[0.3em] text-[#efedf3] outline-none transition placeholder:tracking-normal placeholder:text-[#6f6d77] hover:bg-white/[0.08] focus:bg-white/[0.09] focus:ring-4 ${
                        codeError
                          ? "border-red-300/40 focus:border-red-300/50 focus:ring-red-400/[0.08]"
                          : "border-white/[0.08] focus:border-[#afa2c9]/40 focus:ring-[#9e91bd]/[0.07]"
                      }`}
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
                  {codeError && (
                    <p className="mt-2 text-sm text-red-100">
                      {codeError}
                    </p>
                  )}
                  {!codeError && codeNotice && (
                    <p className="mt-2 text-sm text-[#96939f]">
                      {codeNotice}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="phone" className="mb-2 block text-xs font-medium tracking-wide text-[#aaa7b0]">
                    PHONE
                  </label>
                  <input
                    id="phone"
                    type="tel"
                    autoComplete="tel"
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    placeholder="optional"
                    className="w-full rounded-xl border border-white/[0.08] bg-white/[0.065] px-4 py-3.5 text-base text-[#efedf3] outline-none transition placeholder:text-[#6f6d77] hover:bg-white/[0.08] focus:border-[#afa2c9]/40 focus:bg-white/[0.09] focus:ring-4 focus:ring-[#9e91bd]/[0.07]"
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="firstName" className="mb-2 block text-xs font-medium tracking-wide text-[#aaa7b0]">
                      FIRST NAME
                    </label>
                    <input
                      id="firstName"
                      autoComplete="given-name"
                      value={firstName}
                      onChange={(event) => setFirstName(event.target.value)}
                      placeholder="optional"
                      className="w-full rounded-xl border border-white/[0.08] bg-white/[0.065] px-4 py-3.5 text-base text-[#efedf3] outline-none transition placeholder:text-[#6f6d77] hover:bg-white/[0.08] focus:border-[#afa2c9]/40 focus:bg-white/[0.09] focus:ring-4 focus:ring-[#9e91bd]/[0.07]"
                    />
                  </div>

                  <div>
                    <label htmlFor="lastName" className="mb-2 block text-xs font-medium tracking-wide text-[#aaa7b0]">
                      LAST NAME
                    </label>
                    <input
                      id="lastName"
                      autoComplete="family-name"
                      value={lastName}
                      onChange={(event) => setLastName(event.target.value)}
                      placeholder="optional"
                      className="w-full rounded-xl border border-white/[0.08] bg-white/[0.065] px-4 py-3.5 text-base text-[#efedf3] outline-none transition placeholder:text-[#6f6d77] hover:bg-white/[0.08] focus:border-[#afa2c9]/40 focus:bg-white/[0.09] focus:ring-4 focus:ring-[#9e91bd]/[0.07]"
                    />
                  </div>
                </div>

                {error && (
                  <p className="rounded-xl border border-red-300/20 bg-red-500/10 px-4 py-3 text-sm text-red-100">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  className="mt-2 w-full rounded-xl border border-white/[0.08] bg-[#d3ccdf] px-4 py-3.5 text-sm font-semibold text-[#1c1921] shadow-[0_8px_30px_rgba(0,0,0,0.20)] transition hover:bg-[#e1dbe9] hover:shadow-[0_10px_35px_rgba(0,0,0,0.28)] focus:outline-none focus:ring-4 focus:ring-[#c7bddb]/20 active:scale-[0.99]"
                >
                  Create account
                </button>
              </form>

              <p className="mt-7 text-center text-sm text-[#807d88]">
                Already have an account?{" "}
                <a className="font-medium text-[#bbb3ca] transition hover:text-white" href="/login">
                  Sign in
                </a>
              </p>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}

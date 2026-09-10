import { useState, type SubmitEventHandler } from "react";
import { useNavigate } from "react-router-dom";
import { useToast, useAuth } from "../Context";
import logo from "/src/assets/react.svg";

export default function LoginPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { setUserSession } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");

  const handleContinueAsGuest = async () => {
    const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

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
    }
  };

  const handleSubmit: SubmitEventHandler<HTMLFormElement> = async (event) => {
    event.preventDefault();

    const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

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
    }
  };

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#08090d] text-white">
      {/* =========================================================
          Atmospheric background
          Replace this section with your generated image later:
          
          <img
            src="/images/login-background.webp"
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
          />
          ========================================================= */}

      <div className="absolute inset-0">
        {/* Main environmental gradients */}
        <div
          className="
            absolute inset-0
            bg-[radial-gradient(circle_at_18%_22%,rgba(81,67,123,0.30),transparent_32%),
                radial-gradient(circle_at_78%_64%,rgba(25,79,93,0.20),transparent_36%),
                radial-gradient(circle_at_55%_105%,rgba(116,69,57,0.18),transparent_38%),
                linear-gradient(135deg,#090a10_0%,#11101a_46%,#07090d_100%)]
          "
        />

        {/* Distant moon / portal */}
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
            absolute left-[18%] top-[25%]
            h-24 w-24 rounded-full
            border border-white/5
            bg-white/[0.025]
            shadow-[0_0_90px_rgba(172,164,205,0.12)]
            md:h-32 md:w-32
          "
        />

        {/* Abstract mountain / city silhouettes */}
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

        {/* Atmospheric fog */}
        <div
          className="
            absolute bottom-[8%] left-[5%]
            h-24 w-[70%]
            rounded-full
            bg-white/[0.025]
            blur-3xl
          "
        />

        {/* Dark vignette */}
        <div
          className="
            absolute inset-0
            bg-[radial-gradient(circle_at_center,transparent_20%,rgba(3,4,7,0.28)_68%,rgba(2,3,5,0.78)_100%)]
          "
        />

        {/* Subtle grain */}
        <div
          className="
            absolute inset-0 opacity-[0.045]
            [background-image:url('data:image/svg+xml,%3Csvg_viewBox=%220_0_180_180%22_xmlns=%22http://www.w3.org/2000/svg%22%3E%3Cfilter_id=%22n%22%3E%3CfeTurbulence_type=%22fractalNoise%22_baseFrequency=%22.8%22_numOctaves=%223%22_stitchTiles=%22stitch%22/%3E%3C/filter%3E%3Crect_width=%22100%25%22_height=%22100%25%22_filter=%22url(%23n)%22_opacity=%22.55%22/%3E%3C/svg%3E')]
          "
        />
      </div>

      {/* =========================================================
          Content
          ========================================================= */}
      <div className="relative z-10 flex min-h-screen items-center px-6 py-12 lg:px-16 xl:px-24">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-16">
          {/* Glowing/blending layer behind card */}
          <div
            className="
            pointer-events-none absolute
            h-[580px] w-[580px]
            rounded-full
            bg-[#7d739a]/[0.065]
            blur-[90px]
            "
          />
          {/* =========================================================
              Left-side WorldForge introduction
              ========================================================= */}
          <div className="hidden w-full max-w-[680px] lg:block">

            {/* Logo */}
            <div className="mb-7 flex items-center gap-3">
              {/* FIXME: Replace with actual OpenWorld logo */}
              <img
                src={logo}
                alt="WorldForge logo"
                className="h-10 w-10 object-contain"
              />

              <span className="text-[24px] font-semibold tracking-[-0.04em] text-[#edf0f7]">
                OpenWorld
              </span>
            </div>

            {/* Hero headline */}
            <h1
              className="
                max-w-[650px]
                text-[40px]
                font-bold
                leading-[1.04]
                tracking-[-0.05em]
                text-[#eef1f8]
                xl:text-[48px]
              "
            >
              Create worlds.{" "}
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
                Share ideas.
              </span>

              <br />

              Remix everything.
            </h1>

            {/* Description */}
            <p
              className="
                mt-4
                max-w-[590px]
                text-[15px]
                leading-6
                text-[#9299aa]
              "
            >
              Build, share, and remix interactive fictional worlds with the
              community — powered by version control, branching, and open
              collaboration.
            </p>

            {/* Feature tags */}
            <div className="mt-5 flex flex-wrap gap-2">
              {[
                ["◇", "World Creation"],
                ["↳", "Fork & Remix"],
                ["◆", "Version Control"],
                ["○", "Community"],
              ].map(([icon, label]) => (
                <div
                  key={label}
                  className="
                    flex items-center gap-2
                    rounded-lg
                    border border-white/[0.09]
                    bg-[#131820]/90
                    px-3 py-2
                    font-mono
                    text-xs
                    text-[#8f97a5]
                    shadow-[inset_0_1px_0_rgba(255,255,255,0.025)]
                  "
                >
                  <span className="text-[10px] text-[#707988]">{icon}</span>
                  {label}
                </div>
              ))}
            </div>

            {/* =========================================================
                Knowledge Graph Placeholder
                ========================================================= */}
            <div
              className="
                relative
                mt-5
                flex
                h-[220px]
                items-center
                justify-center
                overflow-hidden
                rounded-2xl
                border border-white/[0.08]
                bg-[#080d13]/90
                shadow-[0_16px_50px_rgba(0,0,0,0.25)]
              "
            >

              {/* FIXME: Replace with actual knowledge graph? */}
              <span>
                [KNOWLEDGE GRAPH PLACEHOLDER]
              </span>
            </div>

            {/* =========================================================
                Stats
                ========================================================= */}
            <div
              className="
                mt-3
                grid grid-cols-3
                overflow-hidden
                rounded-xl
                border border-white/[0.08]
                bg-[#0c1118]/90
              "
            >
              <div className="px-5 py-3">
                <p className="text-lg font-semibold text-[#edf1f7]">
                  14,200+
                </p>

                <p className="mt-0.5 font-mono text-[10px] text-[#545c69]">
                  Worlds Created
                </p>
              </div>

              <div
                className="
                  border-x border-white/[0.08]
                  px-5 py-3
                "
              >
                <p className="text-lg font-semibold text-[#edf1f7]">
                  3,800+
                </p>

                <p className="mt-0.5 font-mono text-[10px] text-[#545c69]">
                  Contributors
                </p>
              </div>

              <div className="px-5 py-3">
                <p className="text-lg font-semibold text-[#edf1f7]">
                  52,000+
                </p>

                <p className="mt-0.5 font-mono text-[10px] text-[#545c69]">
                  Remixes
                </p>
              </div>
            </div>
          </div>

          {/* Login card */}
          <section
            className="
              relative w-full max-w-[430px]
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
            {/* Inner light helps card blend with background */}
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

            <div
              className="
                pointer-events-none
                absolute -bottom-28 -right-24
                h-72 w-72
                rounded-full
                bg-[#4b7680]/[0.06]
                blur-3xl
              "
            />

            <div className="relative">
              {/* Brand */}


              {/* Heading */}
              <div className="mb-8 text-center">
                <h1 className="text-2xl font-medium tracking-[-0.02em] text-[#f1eff5]">
                  Return to your worlds
                </h1>

                <p className="mt-2 text-sm leading-6 text-[#96939f]">
                  Sign in and continue shaping your stories.
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-5">
                {/* Email */}
                <div>
                  <label
                    htmlFor="email"
                    className="mb-2 block text-xs font-medium tracking-wide text-[#aaa7b0]"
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
                    className="
                      w-full rounded-xl
                      border border-white/[0.08]
                      bg-white/[0.065]
                      px-4 py-3.5
                      text-base text-[#efedf3]
                      outline-none
                      transition
                      placeholder:text-[#6f6d77]
                      hover:bg-white/[0.08]
                      focus:border-[#afa2c9]/40
                      focus:bg-white/[0.09]
                      focus:ring-4
                      focus:ring-[#9e91bd]/[0.07]
                    "
                  />
                </div>

                {/* Password */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <label
                      htmlFor="password"
                      className="block text-xs font-medium tracking-wide text-[#aaa7b0]"
                    >
                      PASSWORD
                    </label>

                    <a
                      href="/forgot-password"
                      className="
                        text-xs text-[#918b9e]
                        transition
                        hover:text-[#c5bdd4]
                      "
                    >
                      Forgot password?
                    </a>
                  </div>

                  <div className="relative">
                    <input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(event) => {
                        setPassword(event.target.value);
                        setError("");
                      }}
                      placeholder="Enter your password"
                      className="
                        w-full rounded-xl
                        border border-white/[0.08]
                        bg-white/[0.065]
                        px-4 py-3.5 pr-16
                        text-base text-[#efedf3]
                        outline-none
                        transition
                        placeholder:text-[#6f6d77]
                        hover:bg-white/[0.08]
                        focus:border-[#afa2c9]/40
                        focus:bg-white/[0.09]
                        focus:ring-4
                        focus:ring-[#9e91bd]/[0.07]
                      "
                    />

                    <button
                      type="button"
                      onClick={() => setShowPassword((value) => !value)}
                      className="
                        absolute right-4 top-1/2
                        -translate-y-1/2
                        text-xs font-medium
                        text-[#888591]
                        transition
                        hover:text-[#c6c1cf]
                      "
                    >
                      {showPassword ? "Hide" : "Show"}
                    </button>
                  </div>
                </div>

                {error && (
                  <p className="rounded-xl border border-red-300/20 bg-red-500/10 px-4 py-3 text-sm text-red-100">
                    {error}
                  </p>
                )}

                {/* Sign in */}
                <button
                  type="submit"
                  className="
                    mt-2 w-full
                    rounded-xl
                    border border-white/[0.08]
                    bg-[#d3ccdf]
                    px-4 py-3.5
                    text-sm font-semibold
                    text-[#1c1921]
                    shadow-[0_8px_30px_rgba(0,0,0,0.20)]
                    transition
                    hover:bg-[#e1dbe9]
                    hover:shadow-[0_10px_35px_rgba(0,0,0,0.28)]
                    focus:outline-none
                    focus:ring-4
                    focus:ring-[#c7bddb]/20
                    active:scale-[0.99]
                  "
                >
                  Enter
                </button>
              </form>

              {/* Divider */}
              <div className="my-7 flex items-center gap-4">
                <div className="h-px flex-1 bg-white/[0.07]" />

                <span className="text-[11px] uppercase tracking-[0.16em] text-[#686671]">
                  or
                </span>

                <div className="h-px flex-1 bg-white/[0.07]" />
              </div>

              {/* Google */}
              <button
                type="button"
                className="
                  flex w-full items-center justify-center gap-3
                  rounded-xl
                  border border-white/[0.08]
                  bg-white/[0.035]
                  px-4 py-3.5
                  text-sm font-medium text-[#c7c3cd]
                  transition
                  hover:bg-white/[0.07]
                  hover:text-white
                "
              >
                <svg
                  viewBox="0 0 24 24"
                  className="h-[18px] w-[18px]"
                  aria-hidden="true"
                >
                  <path
                    fill="currentColor"
                    d="M21.35 11.1H12v2.98h5.38c-.23 1.5-1.72 4.4-5.38 4.4A6.48 6.48 0 0 1 12 5.52c2.08 0 3.47.89 4.27 1.65l2.91-2.8A10.6 10.6 0 0 0 12 1.58 10.42 10.42 0 1 0 12 22.42c6.01 0 10-4.23 10-10.18 0-.68-.08-1.2-.15-1.64Z"
                  />
                </svg>

                Continue with Google
              </button>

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
                  text-sm font-medium text-[#c7c3cd]
                  transition
                  hover:bg-white/[0.07]
                  hover:text-white
                "
              >
                <svg
                  viewBox="0 0 24 24"
                  className="h-[18px] w-[18px] shrink-0"
                  aria-hidden="true"
                  fill="none"
                >
                  <path
                    d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm7 8a7 7 0 0 0-14 0"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                  />
                </svg>

                Continue as Guest
              </button>

              {/* Sign up */}
              <p className="mt-7 text-center text-sm text-[#807d88]">
                New to the archive?{" "}
                <a
                  href="/register"
                  className="
                    font-medium text-[#bbb3ca]
                    transition hover:text-white
                  "
                >
                  Create an account
                </a>
              </p>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}

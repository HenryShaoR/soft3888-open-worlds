interface LandingHeaderProps {
  onLogin: () => void;
  onRegister: () => void;
}

export default function LandingHeader({
  onLogin,
  onRegister,
}: LandingHeaderProps) {
  return (
    <header className="absolute left-0 top-0 z-[100] flex w-full items-center justify-between px-10 py-8 max-md:px-[18px] max-md:py-[22px]">
      <button
        type="button"
        className="landing-brand"
        aria-label="OpenWorld home"
      >
        <span className="landing-brand-open">
          OPEN
        </span>

        <span className="landing-brand-world">
          WORLD
        </span>
      </button>

      <nav className="flex gap-6 max-md:gap-2">
        <button
          type="button"
          onClick={onLogin}
          className="
            landing-auth-button
            landing-login-button
            h-12 w-[140px]
            max-md:h-10 max-md:w-[88px]
          "
        >
          LOGIN
        </button>

        <button
          type="button"
          onClick={onRegister}
          className="
            landing-auth-button
            landing-register-button
            h-12 w-[140px]
            max-md:h-10 max-md:w-[88px]
          "
        >
          REGISTER
        </button>
      </nav>
    </header>
  );
}
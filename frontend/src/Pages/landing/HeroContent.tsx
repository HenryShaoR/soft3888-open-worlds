interface HeroContentProps {
  onExplore: () => void;
  onLearnMore: () => void;
}

export default function HeroContent({
  onExplore,
  onLearnMore,
}: HeroContentProps) {
  return (
    <div className="relative z-40 mt-10 flex w-full flex-col items-center px-5 text-center">
      <p className="landing-welcome-text">
        WELCOME TO THE
      </p>

      <div className="relative flex w-full justify-center">
        <h1 className="landing-main-title">
          <span>OP</span>

          <span className="landing-special-e">
            <span />
            <span />
            <span />
          </span>

          <span>NWORLD</span>
        </h1>

        <div className="landing-title-light-scan" />
      </div>

      <div className="landing-hero-description">
        <p>
            Build your own creative worlds with AI inspirations!
        </p>

        <p>
          Hope you enjoy the time.
        </p>
      </div>

      <div className="relative z-[60] mt-10 flex items-center justify-center gap-7 max-md:flex-col max-md:gap-[14px]">
        <button
          type="button"
          onClick={onExplore}
          className="landing-primary-button"
        >
          <span>
            EXPLORE THE WORLD
          </span>

          <span className="landing-button-arrow">
            →
          </span>
        </button>

        <button
          type="button"
          onClick={onLearnMore}
          className="landing-secondary-button"
        >
          LEARN MORE
        </button>
      </div>
    </div>
  );
}
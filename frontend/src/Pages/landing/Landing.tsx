import { useRef } from "react";
import { useNavigate } from "react-router-dom";

import LandingHeader from "./LandingHeader";
import TechBackground from "./TechBackground";
import WorldVisual from "./WorldVisual";
import HeroContent from "./HeroContent";
import LearnMoreSection from "./LearnMoreSection";

import "./landing_animations.css";

export default function Landing() {
  const navigate = useNavigate();

  const learnMoreRef = useRef<HTMLElement | null>(null);

  const handleLogin = () => {
    navigate("/login");
  };

  const handleRegister = () => {
    navigate("/register");
  };

  const handleExplore = () => {
    navigate("/login");
  };

  const handleLearnMore = () => {
    learnMoreRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  };

  return (
    <main className="landing-page relative min-h-screen overflow-x-hidden bg-[#01040d] text-white">
      <LandingHeader
        onLogin={handleLogin}
        onRegister={handleRegister}
      />

      <section className="landing-hero relative flex min-h-screen items-center justify-center overflow-hidden">
        <TechBackground />

        <WorldVisual />

        <HeroContent
          onExplore={handleExplore}
          onLearnMore={handleLearnMore}
        />

        <button
          type="button"
          onClick={handleLearnMore}
          className="landing-scroll-indicator"
          aria-label="Scroll to learn more"
        >
          <div className="landing-mouse">
            <span />
          </div>

          <span className="landing-scroll-chevron">
            ⌄
          </span>
        </button>
      </section>

      <LearnMoreSection
        sectionRef={learnMoreRef}
        onExplore={handleExplore}
      />
    </main>
  );
}
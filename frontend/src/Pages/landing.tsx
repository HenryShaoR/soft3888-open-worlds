import { useNavigate } from "react-router-dom";
import earthImage from "../assets/earth.png";
import "./landing.css";

export default function Landing() {
  const navigate = useNavigate();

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
    document
      .getElementById("learn-more")
      ?.scrollIntoView({
        behavior: "smooth",
      });
  };

  return (
    <main className="landing-page">
      {/* =====================================================
          GLOBAL BACKGROUND
      ====================================================== */}

      <div className="space-background" />

      <div className="nebula nebula-left" />
      <div className="nebula nebula-right" />

      <div className="stars stars-one" />
      <div className="stars stars-two" />
      <div className="stars stars-three" />

      {/* =====================================================
          HEADER
      ====================================================== */}

      <header className="landing-header">
        <button
          type="button"
          className="brand"
          onClick={() => navigate("/")}
        >
          <span className="brand-open">OPEN</span>
          <span className="brand-world">WORLD</span>
        </button>

        <nav className="auth-nav">
          <button
            type="button"
            className="nav-button login-btn"
            onClick={handleLogin}
          >
            LOGIN
          </button>

          <button
            type="button"
            className="nav-button register-btn"
            onClick={handleRegister}
          >
            REGISTER
          </button>
        </nav>
      </header>

      {/* =====================================================
          HERO
      ====================================================== */}

      <section className="hero">
        {/* ===================================================
            FUTURISTIC BACKGROUND
        ==================================================== */}

        <div className="digital-grid" />

        <div className="global-scan" />

        {/* HUD LEFT TOP */}

        <div className="tech-hud hud-left-top">
          <div className="hud-line">
            <span className="hud-dot" />
            NODE_07
          </div>

          <span>SYNC 98.42%</span>
          <span>UPLINK ACTIVE</span>
        </div>

        {/* HUD RIGHT */}

        <div className="tech-hud hud-right-middle">
          <div className="hud-line">
            <span className="hud-dot purple-hud-dot" />
            NETWORK ACTIVE
          </div>

          <span>0x4F 0x57</span>
          <span>LATENCY 12ms</span>
        </div>

        {/* HUD LEFT BOTTOM */}

        <div className="tech-hud hud-left-bottom">
          <span>01001101</span>
          <span>DISTRIBUTED SYSTEM</span>
          <span>CHANNEL 04</span>
        </div>

        {/* HUD RIGHT BOTTOM */}

        <div className="tech-hud hud-right-bottom">
          <span>WORLD://CONNECTED</span>
          <span>NODE COUNT 12</span>
        </div>

        {/* ===================================================
            DATA STREAMS
        ==================================================== */}

        <div className="data-stream stream-1">
          <span />
        </div>

        <div className="data-stream stream-2">
          <span />
        </div>

        <div className="data-stream stream-3">
          <span />
        </div>

        <div className="data-stream stream-4">
          <span />
        </div>

        {/* ===================================================
            WORLD AREA
        ==================================================== */}

        <div
          className="world-container"
          aria-hidden="true"
        >
          {/* ===============================================
              ORIGINAL ENERGY RINGS
          ================================================ */}

          <div className="energy-ring ring-outer" />

          <div className="energy-ring ring-middle">
            <div className="ring-energy blue-ring-energy" />
            <div className="ring-energy purple-ring-energy" />
          </div>

          <div className="energy-ring ring-inner" />

          {/* ===============================================
              ORBITS
          ================================================ */}

          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />

          {/* ===============================================
              FINAL DIGITAL DATA RINGS
              Appear after 3 seconds
          ================================================ */}

          <div className="data-ring data-ring-one">
            <span className="data-dot dot-a" />
            <span className="data-dot dot-b" />
            <span className="data-dot dot-c" />
          </div>

          <div className="data-ring data-ring-two">
            <span className="data-dot dot-d" />
            <span className="data-dot dot-e" />
          </div>

          {/* ===============================================
              MASTER NODE NETWORK
          ================================================ */}

          <div className="node-network">
            <svg
              className="network-svg"
              viewBox="0 0 1000 1000"
              preserveAspectRatio="none"
            >
              <defs>
                <linearGradient
                  id="networkGradient"
                  x1="0%"
                  y1="0%"
                  x2="100%"
                  y2="100%"
                >
                  <stop
                    offset="0%"
                    stopColor="#38d8ff"
                  />

                  <stop
                    offset="50%"
                    stopColor="#5f82ff"
                  />

                  <stop
                    offset="100%"
                    stopColor="#c45bff"
                  />
                </linearGradient>
              </defs>

              {/* MASTER -> FIRST LAYER */}

              <path
                className="network-line line-1"
                pathLength="1"
                d="M500 500 C430 420 370 350 300 285"
              />

              <path
                className="network-line line-2"
                pathLength="1"
                d="M500 500 C570 420 635 350 710 275"
              />

              <path
                className="network-line line-3"
                pathLength="1"
                d="M500 500 C400 500 315 500 220 500"
              />

              <path
                className="network-line line-4"
                pathLength="1"
                d="M500 500 C605 500 690 500 790 500"
              />

              <path
                className="network-line line-5"
                pathLength="1"
                d="M500 500 C440 585 390 655 315 720"
              />

              <path
                className="network-line line-6"
                pathLength="1"
                d="M500 500 C560 585 625 655 700 720"
              />

              {/* FIRST LAYER -> OUTER LAYER */}

              <path
                className="network-line line-7"
                pathLength="1"
                d="M300 285 C240 235 185 200 135 170"
              />

              <path
                className="network-line line-8"
                pathLength="1"
                d="M300 285 C230 315 180 340 120 365"
              />

              <path
                className="network-line line-9"
                pathLength="1"
                d="M710 275 C775 230 825 205 875 180"
              />

              <path
                className="network-line line-10"
                pathLength="1"
                d="M790 500 C850 470 890 440 930 410"
              />

              <path
                className="network-line line-11"
                pathLength="1"
                d="M315 720 C250 755 200 790 145 835"
              />

              <path
                className="network-line line-12"
                pathLength="1"
                d="M700 720 C770 755 820 785 875 825"
              />

              {/* CROSS CONNECTION */}

              <path
                className="network-line line-13"
                pathLength="1"
                d="M300 285 C430 210 585 200 710 275"
              />

              <path
                className="network-line line-14"
                pathLength="1"
                d="M220 500 C250 390 270 340 300 285"
              />

              <path
                className="network-line line-15"
                pathLength="1"
                d="M790 500 C765 390 745 330 710 275"
              />

              <path
                className="network-line line-16"
                pathLength="1"
                d="M315 720 C430 790 585 790 700 720"
              />
            </svg>

            {/* =============================================
                MASTER NODE
            ============================================== */}

            <div className="master-node">
              <div className="master-core" />

              <div className="master-ring master-ring-one" />
              <div className="master-ring master-ring-two" />
            </div>

            {/* =============================================
                FIRST LAYER
            ============================================== */}

            <span className="network-node node-1" />

            <span className="network-node purple-node node-2" />

            <span className="network-node node-3" />

            <span className="network-node purple-node node-4" />

            <span className="network-node node-5" />

            <span className="network-node purple-node node-6" />

            {/* =============================================
                OUTER LAYER
            ============================================== */}

            <span className="network-node outer-node node-7" />

            <span className="network-node outer-node purple-node node-8" />

            <span className="network-node outer-node node-9" />

            <span className="network-node outer-node purple-node node-10" />

            <span className="network-node outer-node node-11" />

            <span className="network-node outer-node purple-node node-12" />
          </div>

          {/* ===============================================
              EARTH
          ================================================ */}

          <div className="earth-reveal">
            <div className="earth-wrapper">
              <div className="earth-back-glow" />

              <img
                src={earthImage}
                alt=""
                className="earth"
              />

              <div className="earth-atmosphere" />
            </div>
          </div>

          {/* ===============================================
              HUD SHAPES
          ================================================ */}

          <span className="hexagon hex-one" />
          <span className="hexagon hex-two" />
          <span className="hexagon hex-three" />
          <span className="hexagon hex-four" />

          <div className="tech-corner tech-corner-one" />
          <div className="tech-corner tech-corner-two" />
        </div>

        {/* ===================================================
            REAL UI
            ALWAYS VISIBLE
        ==================================================== */}

        <div className="hero-content">
          <p className="welcome-text">
            WELCOME TO THE
          </p>

          <div className="title-container">
            <h1 className="main-title">
              <span>OP</span>

              <span className="special-e">
                <span />
                <span />
                <span />
              </span>

              <span>NWORLD</span>
            </h1>

            <div className="title-light-scan" />
          </div>

          <div className="hero-description">
            <p>
              Build your own creative worlds with AI inspirations!
            </p>

            <p>
              Hope you enjoy the time.
            </p>
          </div>

          {/* ===============================================
              BUTTONS ALWAYS VISIBLE
          ================================================ */}

          <div className="hero-actions">
            <button
              type="button"
              className="primary-button"
              onClick={handleExplore}
            >
              <span>
                EXPLORE THE WORLD
              </span>

              <span className="button-arrow">
                →
              </span>
            </button>

            <button
              type="button"
              className="secondary-button"
              onClick={handleLearnMore}
            >
              LEARN MORE
            </button>
          </div>
        </div>

        {/* ===================================================
            PARTICLES
        ==================================================== */}

        <span className="particle particle-1" />
        <span className="particle particle-2" />
        <span className="particle particle-3" />
        <span className="particle particle-4" />

        <span className="particle particle-5" />
        <span className="particle particle-6" />
        <span className="particle particle-7" />
        <span className="particle particle-8" />

        {/* ===================================================
            SCROLL
        ==================================================== */}

        <button
          type="button"
          className="scroll-indicator"
          onClick={handleLearnMore}
          aria-label="Learn more"
        >
          <div className="mouse">
            <span />
          </div>

          <span className="scroll-chevron">
            ⌄
          </span>
        </button>
      </section>

      {/* =====================================================
          LEARN MORE
      ====================================================== */}

      <section
        id="learn-more"
        className="learn-more-section"
      >
        <div className="learn-more-content">
          <p className="section-label">
            DISCOVER
          </p>

          <h2>
            Explore infinite possibilities within you own worlds.
          </h2>

          <p>
            ex: world 1
          </p>

          <p>
            ex: world 2
          </p>

          <p>
            ex: world 3
          </p>
         
          <button
            type="button"
            className="learn-more-explore"
            onClick={handleExplore}
          >
            START EXPLORING →
          </button>
        </div>
      </section>
    </main>
  );
}
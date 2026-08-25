import { useRef } from "react";
import { useNavigate } from "react-router-dom";
import earthImage from "../assets/earth.png";

/* =========================================================
   HELPERS
========================================================= */

const cx = (...classes: Array<string | false | null | undefined>) =>
  classes.filter(Boolean).join(" ");

const authBtn =
  "h-12 w-[140px] rounded-xl border bg-black/40 text-sm tracking-[1.7px] text-white backdrop-blur-md transition-all duration-300 hover:-translate-y-[3px] max-md:h-10 max-md:w-[88px] max-md:text-[10px]";

const dotBase =
  "absolute h-[7px] w-[7px] rounded-full shadow-[0_0_6px_white,0_0_14px_rgba(62,200,255,0.9)]";

const hudBase =
  "landing-tech-hud pointer-events-none absolute z-[18] flex flex-col gap-[5px] font-mono text-[9px] tracking-[2px] opacity-0 max-md:hidden";

/* =========================================================
   DATA
========================================================= */

const hudItems = [
  {
    position: "left-[7%] top-[24%]",
    color: "text-cyan-300/40",
    dot: "bg-cyan-300 shadow-[0_0_8px_#60dfff]",
    lines: ["NODE_07", "SYNC 98.42%", "UPLINK ACTIVE"],
  },
  {
    position: "right-[7%] top-[42%]",
    color: "text-purple-300/40",
    dot: "bg-purple-400 shadow-[0_0_8px_#ca67ff]",
    lines: ["NETWORK ACTIVE", "0x4F 0x57", "LATENCY 12ms"],
  },
  {
    position: "left-[9%] bottom-[19%]",
    color: "text-cyan-300/40",
    dot: "bg-cyan-300 shadow-[0_0_8px_#60dfff]",
    lines: ["01001101", "DISTRIBUTED SYSTEM", "CHANNEL 04"],
  },
  {
    position: "right-[8%] bottom-[17%]",
    color: "text-purple-300/40",
    dot: "bg-purple-400 shadow-[0_0_8px_#ca67ff]",
    lines: ["WORLD://CONNECTED", "NODE COUNT 12"],
  },
];

const particles = [
  ["left-[21%] top-[20%]", "-2s"],
  ["left-[10%] top-[31%]", "-4s"],
  ["bottom-[24%] left-[18%]", "-5s"],
  ["right-[18%] top-[22%]", "-1s"],
  ["right-[10%] top-[49%]", "-6s"],
  ["bottom-[17%] right-[24%]", "-3s"],
  ["left-[48%] top-[16%]", "-7s"],
  ["bottom-[12%] left-[42%]", "-1.5s"],
];

const streams = [
  ["left-[6%] top-[32%]", "rotate(-4deg)", "3.1s"],
  ["right-[7%] top-[28%]", "rotate(5deg) scaleX(-1)", "3.4s"],
  ["bottom-[27%] left-[14%]", "rotate(7deg)", "3.7s"],
  ["bottom-[23%] right-[13%]", "rotate(-6deg) scaleX(-1)", "4s"],
];

const networkPaths = [
  ["M500 500 C430 420 370 350 300 285", "0.22s"],
  ["M500 500 C570 420 635 350 710 275", "0.30s"],
  ["M500 500 C400 500 315 500 220 500", "0.38s"],
  ["M500 500 C605 500 690 500 790 500", "0.46s"],
  ["M500 500 C440 585 390 655 315 720", "0.54s"],
  ["M500 500 C560 585 625 655 700 720", "0.62s"],

  ["M300 285 C240 235 185 200 135 170", "0.95s"],
  ["M300 285 C230 315 180 340 120 365", "1.03s"],
  ["M710 275 C775 230 825 205 875 180", "1.11s"],
  ["M790 500 C850 470 890 440 930 410", "1.19s"],
  ["M315 720 C250 755 200 790 145 835", "1.27s"],
  ["M700 720 C770 755 820 785 875 825", "1.35s"],

  ["M300 285 C430 210 585 200 710 275", "1.52s"],
  ["M220 500 C250 390 270 340 300 285", "1.60s"],
  ["M790 500 C765 390 745 330 710 275", "1.68s"],
  ["M315 720 C430 790 585 790 700 720", "1.76s"],
];

const nodes = [
  { id: 1, pos: "left-[30%] top-[28.5%]", delay: "0.55s", purple: false, outer: false },
  { id: 2, pos: "left-[71%] top-[27.5%]", delay: "0.63s", purple: true, outer: false },
  { id: 3, pos: "left-[22%] top-1/2", delay: "0.71s", purple: false, outer: false },
  { id: 4, pos: "left-[79%] top-1/2", delay: "0.79s", purple: true, outer: false },
  { id: 5, pos: "left-[31.5%] top-[72%]", delay: "0.87s", purple: false, outer: false },
  { id: 6, pos: "left-[70%] top-[72%]", delay: "0.95s", purple: true, outer: false },

  { id: 7, pos: "left-[13.5%] top-[17%]", delay: "1.18s", purple: false, outer: true },
  { id: 8, pos: "left-[12%] top-[36.5%]", delay: "1.26s", purple: true, outer: true },
  { id: 9, pos: "left-[87.5%] top-[18%]", delay: "1.34s", purple: false, outer: true },
  { id: 10, pos: "left-[93%] top-[41%]", delay: "1.42s", purple: true, outer: true },
  { id: 11, pos: "left-[14.5%] top-[83.5%]", delay: "1.50s", purple: false, outer: true },
  { id: 12, pos: "left-[87.5%] top-[82.5%]", delay: "1.58s", purple: true, outer: true },
];

const dataDots = [
  { id: "a", ring: 1, pos: "left-[7%] top-[47%]", color: "bg-white" },
  { id: "b", ring: 1, pos: "right-[13%] top-[18%]", color: "bg-purple-400" },
  { id: "c", ring: 1, pos: "bottom-[7%] left-[54%]", color: "bg-white" },
  { id: "d", ring: 2, pos: "left-[52%] top-[9%]", color: "bg-cyan-300" },
  { id: "e", ring: 2, pos: "bottom-[37%] right-[3%]", color: "bg-purple-400" },
];

/* =========================================================
   LANDING
========================================================= */

export default function Landing() {
  const navigate = useNavigate();
  const learnMoreRef = useRef<HTMLElement | null>(null);

  const scrollToLearnMore = () =>
    learnMoreRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });

  return (<>
    <style>{`
    /* =========================================================
   LANDING ANIMATIONS
========================================================= */


/* ================= NEBULA ================= */

.landing-nebula-left {
  animation: landing-nebula-left 5s ease-in-out infinite alternate;
}

.landing-nebula-right {
  animation: landing-nebula-right 5.5s ease-in-out infinite alternate;
}

@keyframes landing-nebula-left {
  from {
    transform: scale(0.9) translateX(0);
    opacity: 0.42;
  }

  to {
    transform: scale(1.2) translateX(65px);
    opacity: 0.8;
  }
}

@keyframes landing-nebula-right {
  from {
    transform: scale(0.9);
    opacity: 0.42;
  }

  to {
    transform: scale(1.22) translateX(-65px);
    opacity: 0.85;
  }
}


/* ================= STARS ================= */

.landing-stars-one {
  animation: landing-stars-one 55s linear infinite;
}

.landing-stars-two {
  animation: landing-stars-two 70s linear infinite;
}

.landing-stars-three {
  animation: landing-stars-three 3.5s ease-in-out infinite alternate;
}

@keyframes landing-stars-one {
  to {
    transform: translateY(-110px);
  }
}

@keyframes landing-stars-two {
  to {
    transform: translate(90px, -90px);
  }
}

@keyframes landing-stars-three {
  from {
    opacity: 0.16;
  }

  to {
    opacity: 0.52;
  }
}


/* ================= DIGITAL GRID ================= */

.landing-digital-grid {
  animation: landing-grid-show 1s ease 3s forwards;
}

.landing-digital-grid::before {
  content: "";
  position: absolute;
  left: -25%;
  bottom: -42%;
  width: 150%;
  height: 150%;

  transform: perspective(500px) rotateX(63deg);
  transform-origin: center bottom;

  background-image:
    linear-gradient(
      rgba(44, 151, 255, 0.26) 1px,
      transparent 1px
    ),
    linear-gradient(
      90deg,
      rgba(125, 75, 255, 0.2) 1px,
      transparent 1px
    );

  background-size: 58px 58px;
  animation: landing-grid-move 7s linear infinite;
}

@keyframes landing-grid-show {
  to {
    opacity: 0.18;
  }
}

@keyframes landing-grid-move {
  to {
    background-position: 0 58px;
  }
}


/* ================= GLOBAL SCANNER ================= */

.landing-global-scan {
  animation: landing-global-scan 7s ease-in-out 3.5s infinite;
}

@keyframes landing-global-scan {
  0% {
    top: -15%;
    opacity: 0;
  }

  10% {
    opacity: 0.7;
  }

  55% {
    opacity: 0.4;
  }

  75% {
    opacity: 0;
  }

  100% {
    top: 110%;
    opacity: 0;
  }
}


/* ================= HUD ================= */

.landing-tech-hud {
  animation:
    landing-hud-show 1s ease 3s forwards,
    landing-hud-float 5s ease-in-out 4s infinite alternate;
}

@keyframes landing-hud-show {
  to {
    opacity: 0.35;
  }
}

@keyframes landing-hud-float {
  from {
    transform: translateY(-4px);
  }

  to {
    transform: translateY(5px);
  }
}


/* ================= DATA STREAM ================= */

.landing-data-stream {
  animation: landing-stream-show 1s ease forwards;
}

.landing-data-stream span {
  animation: landing-data-fly 4s linear infinite;
}

@keyframes landing-stream-show {
  to {
    opacity: 0.48;
  }
}

@keyframes landing-data-fly {
  0% {
    transform: translateX(-130px) scaleX(0.2);
    opacity: 0;
  }

  20% {
    opacity: 1;
  }

  60% {
    transform: translateX(20px) scaleX(1);
    opacity: 0.8;
  }

  100% {
    transform: translateX(180px) scaleX(0.2);
    opacity: 0;
  }
}


/* ================= PARTICLES ================= */

.landing-particle {
  animation: landing-particle 8s linear infinite;
}

@keyframes landing-particle {
  0% {
    opacity: 0;
    transform: translate(0, 25px) scale(0.6);
  }

  25% {
    opacity: 1;
  }

  75% {
    opacity: 1;
  }

  100% {
    opacity: 0;
    transform: translate(30px, -90px) scale(1.4);
  }
}


/* ================= ROTATION ================= */

@keyframes landing-rotate-cw {
  to {
    transform: rotate(360deg);
  }
}

@keyframes landing-rotate-ccw {
  to {
    transform: rotate(-360deg);
  }
}

@keyframes landing-orbit-one {
  from {
    transform: rotate(13deg);
  }

  to {
    transform: rotate(373deg);
  }
}

@keyframes landing-orbit-two {
  from {
    transform: rotate(-17deg);
  }

  to {
    transform: rotate(-377deg);
  }
}


/* ================= ENERGY ================= */

.landing-energy-pulse {
  animation: landing-energy-pulse 3s ease-in-out infinite alternate;
}

@keyframes landing-energy-pulse {
  from {
    opacity: 0.35;
    transform: scale(1);
  }

  to {
    opacity: 0.82;
    transform: scale(1.28);
  }
}


/* ================= DATA RINGS ================= */

.landing-data-ring-one {
  animation:
    landing-ring-show 0.8s ease 3s forwards,
    landing-ring-cw 18s linear 3s infinite;
}

.landing-data-ring-two {
  animation:
    landing-ring-show 0.8s ease 3.15s forwards,
    landing-ring-ccw 24s linear 3.15s infinite;
}

@keyframes landing-ring-show {
  to {
    opacity: 0.68;
  }
}

@keyframes landing-ring-cw {
  from {
    transform: translate(-50%, -50%) rotate(0deg);
  }

  to {
    transform: translate(-50%, -50%) rotate(360deg);
  }
}

@keyframes landing-ring-ccw {
  from {
    transform: translate(-50%, -50%) rotate(360deg);
  }

  to {
    transform: translate(-50%, -50%) rotate(0deg);
  }
}


/* ================= DATA DOT ================= */

.landing-data-dot {
  animation: landing-dot-pulse 1.5s ease-in-out infinite alternate;
}

@keyframes landing-dot-pulse {
  from {
    opacity: 0.5;
    transform: scale(0.7);
  }

  to {
    opacity: 1;
    transform: scale(1.4);
  }
}


/* ================= NETWORK ================= */

.landing-node-network {
  animation: landing-network-hide 0.45s ease 2.1s forwards;
}

@keyframes landing-network-hide {
  from {
    opacity: 1;
    transform: scale(1);
    filter: blur(0);
  }

  to {
    opacity: 0.08;
    transform: scale(1.08);
    filter: blur(1px);
  }
}


/* ================= SVG NETWORK LINE ================= */

.landing-network-line {
  fill: none;
  stroke: url(#landingNetworkGradient);
  stroke-width: 1.6;
  stroke-linecap: round;

  stroke-dasharray: 1;
  stroke-dashoffset: 1;

  vector-effect: non-scaling-stroke;

  filter: drop-shadow(
    0 0 5px rgba(80, 180, 255, 0.65)
  );

  animation: landing-network-line 0.42s ease forwards;
}

@keyframes landing-network-line {
  to {
    stroke-dashoffset: 0;
  }
}


/* ================= MASTER NODE ================= */

.landing-master-node {
  transform: translate(-50%, -50%) scale(0.15);
  animation: landing-master-show 0.32s ease forwards;
}

.landing-master-core {
  animation: landing-master-pulse 0.8s ease-in-out infinite alternate;
}

.landing-master-ring {
  animation: landing-master-ring 1s ease-out infinite;
}

@keyframes landing-master-show {
  to {
    opacity: 1;
    transform: translate(-50%, -50%) scale(1);
  }
}

@keyframes landing-master-pulse {
  to {
    transform: scale(1.18);
  }
}

@keyframes landing-master-ring {
  0% {
    opacity: 0;
    transform: scale(0.7);
  }

  45% {
    opacity: 0.9;
  }

  100% {
    opacity: 0;
    transform: scale(1.4);
  }
}


/* ================= NETWORK NODES ================= */

.landing-network-node {
  transform: translate(-50%, -50%) scale(0.2);

  animation:
    landing-node-show 0.3s ease forwards,
    landing-node-pulse 0.8s ease-in-out infinite alternate;
}

@keyframes landing-node-show {
  to {
    opacity: 1;
    transform: translate(-50%, -50%) scale(1);
  }
}

@keyframes landing-node-pulse {
  to {
    filter: brightness(1.5);
  }
}


/* ================= EARTH ================= */

.landing-earth-reveal {
  transform: translate(-50%, -50%) scale(0.18);
  animation: landing-earth-show 0.8s ease 2.2s forwards;
}

.landing-earth-wrapper {
  animation: landing-earth-float 5s ease-in-out 3s infinite;
}

.landing-earth-back-glow {
  animation: landing-earth-glow 2.7s ease-in-out 3s infinite alternate;
}

@keyframes landing-earth-show {
  0% {
    opacity: 0;
    transform: translate(-50%, -50%) scale(0.18);
    filter: blur(11px) brightness(1.6);
  }

  55% {
    opacity: 0.85;
  }

  100% {
    opacity: 1;
    transform: translate(-50%, -50%) scale(1);
    filter: blur(0) brightness(1);
  }
}

@keyframes landing-earth-float {
  0%,
  100% {
    transform: translateY(0);
  }

  50% {
    transform: translateY(-8px);
  }
}

@keyframes landing-earth-glow {
  from {
    opacity: 0.62;
  }

  to {
    opacity: 1;
  }
}


/* ================= HEXAGON ================= */

.landing-hexagon {
  width: 44px;
  height: 39px;
  opacity: 0.5;

  clip-path: polygon(
    25% 0%,
    75% 0%,
    100% 50%,
    75% 100%,
    25% 100%,
    0% 50%
  );

  border: 1px solid rgba(41, 164, 255, 0.62);

  animation: landing-hexagon 6s ease-in-out infinite alternate;
}

@keyframes landing-hexagon {
  from {
    transform: translateY(-7px);
    opacity: 0.25;
  }

  to {
    transform: translateY(10px) rotate(14deg);
    opacity: 0.72;
  }
}


/* ================= TITLE SCAN ================= */

.landing-title-light-scan {
  animation: landing-title-scan 5.5s ease-in-out infinite;
}

@keyframes landing-title-scan {
  0% {
    left: -35%;
    opacity: 0;
  }

  30% {
    opacity: 0;
  }

  50% {
    opacity: 1;
  }

  100% {
    left: 100%;
    opacity: 0;
  }
}


/* ================= SCROLL INDICATOR ================= */

.landing-scroll-dot {
  animation: landing-scroll 1.5s ease-in-out infinite;
}

@keyframes landing-scroll {
  from {
    transform: translateY(0);
    opacity: 1;
  }

  to {
    transform: translateY(18px);
    opacity: 0;
  }
}


/* ================= ACCESSIBILITY ================= */

@media (prefers-reduced-motion: reduce) {
  .landing-page *,
  .landing-page *::before,
  .landing-page *::after {
    animation-duration: 0.01ms !important;
    animation-delay: 0ms !important;
    animation-iteration-count: 1 !important;
  }

  .landing-node-network {
    opacity: 0.08;
  }

  .landing-earth-reveal {
    opacity: 1;
    filter: none;
    transform: translate(-50%, -50%) scale(1);
  }

  .landing-digital-grid {
    opacity: 0.18;
  }

  .landing-data-ring-one,
  .landing-data-ring-two {
    opacity: 0.55;
  }
}
    `}</style>
    <main className="landing-page relative min-h-screen overflow-x-hidden bg-[#01040d] text-white">

      {/* ================= HEADER ================= */}

      <header className="absolute left-0 top-0 z-[100] flex w-full items-center justify-between px-10 py-8 max-md:px-[18px] max-md:py-[22px]">
        <button
          type="button"
          onClick={() => navigate("/")}
          aria-label="OpenWorld home"
          className="border-0 bg-transparent p-0 text-[21px] font-medium tracking-[8px] max-md:text-[15px] max-md:tracking-[4px] max-[480px]:hidden"
        >
          <span className="text-[#27ddff] [text-shadow:0_0_12px_rgba(39,221,255,0.85)]">
            OPEN
          </span>
          <span className="text-[#c84fff] [text-shadow:0_0_12px_rgba(200,79,255,0.75)]">
            WORLD
          </span>
        </button>

        <nav className="flex gap-6 max-md:gap-2">
          <button
            type="button"
            onClick={() => navigate("/login")}
            className={`${authBtn} border-cyan-400/60 hover:bg-cyan-500/10 hover:shadow-[0_0_25px_rgba(0,187,255,0.48)]`}
          >
            LOGIN
          </button>

          <button
            type="button"
            onClick={() => navigate("/register")}
            className={`${authBtn} border-purple-500/60 hover:bg-purple-500/10 hover:shadow-[0_0_25px_rgba(186,46,255,0.52)]`}
          >
            REGISTER
          </button>
        </nav>
      </header>

      {/* ================= HERO ================= */}

      <section className="relative flex min-h-screen items-center justify-center overflow-hidden">

        {/* Background */}

        <div className="pointer-events-none absolute inset-0 z-0 [background:radial-gradient(circle_at_50%_42%,rgba(14,55,115,0.82)_0%,rgba(5,18,48,0.88)_29%,rgba(2,7,22,0.97)_60%,#00030a_100%)]" />

        {/* Nebula */}

        <div className="landing-nebula-left pointer-events-none absolute left-[-370px] top-[250px] z-[1] h-[680px] w-[680px] rounded-full bg-[radial-gradient(circle,rgba(0,193,255,0.62),rgba(0,102,255,0.19),transparent_70%)] blur-[80px]" />

        <div className="landing-nebula-right pointer-events-none absolute right-[-370px] top-[260px] z-[1] h-[680px] w-[680px] rounded-full bg-[radial-gradient(circle,rgba(193,48,255,0.67),rgba(95,13,255,0.2),transparent_70%)] blur-[80px]" />

        {/* Stars */}

        <div className="landing-stars-one pointer-events-none absolute inset-0 z-[2] opacity-50 [background-image:radial-gradient(white_1px,transparent_1.3px)] [background-size:95px_95px]" />

        <div className="landing-stars-two pointer-events-none absolute inset-0 z-[2] opacity-40 [background-image:radial-gradient(#52caff_1px,transparent_1.4px)] [background-position:40px_65px] [background-size:150px_150px]" />

        <div className="landing-stars-three pointer-events-none absolute inset-0 z-[2] opacity-30 [background-image:radial-gradient(#bd5cff_1px,transparent_1.4px)] [background-size:215px_215px]" />

        {/* Digital grid */}

        <div className="landing-digital-grid pointer-events-none absolute bottom-0 left-0 right-0 z-[3] h-[58%] overflow-hidden opacity-0 [mask-image:linear-gradient(to_top,rgba(0,0,0,0.9),rgba(0,0,0,0.3),transparent)]" />

        {/* Scanner */}

        <div className="landing-global-scan pointer-events-none absolute left-0 top-[-15%] z-[17] h-[110px] w-full opacity-0 blur-[4px] [background:linear-gradient(to_bottom,transparent,rgba(53,203,255,0.02),rgba(102,157,255,0.12),rgba(184,80,255,0.06),transparent)]">
          <div className="absolute left-0 right-0 top-1/2 h-px shadow-[0_0_17px_rgba(75,171,255,0.5)] [background:linear-gradient(90deg,transparent,rgba(53,198,255,0.65),rgba(255,255,255,0.85),rgba(190,77,255,0.65),transparent)]" />
        </div>

        {/* HUD */}

        {hudItems.map((hud) => (
          <div key={hud.position} className={cx(hudBase, hud.position, hud.color)}>
            {hud.lines.map((line, index) => (
              <div key={line} className={index === 0 ? "flex items-center gap-2" : ""}>
                {index === 0 && <span className={cx("h-[5px] w-[5px] rounded-full", hud.dot)} />}
                <span>{line}</span>
              </div>
            ))}
          </div>
        ))}

        {/* Data streams */}

        {streams.map(([position, transform, delay], index) => (
          <div
            key={index}
            className={cx(
              "landing-data-stream pointer-events-none absolute z-[15] h-px w-[175px] opacity-0",
              position,
            )}
            style={{ transform, animationDelay: delay }}
          >
            <span className="absolute right-0 h-px w-[95px] shadow-[0_0_8px_rgba(75,202,255,0.75)] [background:linear-gradient(90deg,transparent,rgba(84,211,255,0.78),white)]" />
          </div>
        ))}

        {/* Particles */}

        {particles.map(([position, delay], index) => (
          <span
            key={index}
            style={{ animationDelay: delay }}
            className={cx(
              "landing-particle pointer-events-none absolute z-[14] h-[3px] w-[3px] rounded-full bg-white shadow-[0_0_9px_#5ed4ff]",
              position,
            )}
          />
        ))}

        {/* ================= WORLD ================= */}

        <div
          aria-hidden="true"
          className="pointer-events-none absolute z-[5] flex aspect-square w-[min(1120px,78vw)] items-center justify-center max-[1000px]:w-[105vw] max-md:w-[140vw] max-[480px]:w-[175vw]"
        >
          {/* Main rings */}

          <div className="absolute h-[80%] w-[80%] rounded-full border border-blue-400/25 shadow-[0_0_24px_rgba(0,128,255,0.15)] animate-[landing-rotate-cw_42s_linear_infinite]" />

          <div className="absolute h-[71%] w-[71%] rounded-full border border-blue-400/30 shadow-[0_0_32px_rgba(0,160,255,0.2)] animate-[landing-rotate-ccw_30s_linear_infinite]">
            <div className="landing-energy-pulse absolute left-[-120px] top-[29%] h-60 w-60 rounded-full bg-cyan-400/40 blur-[46px]" />
            <div className="landing-energy-pulse absolute bottom-[20%] right-[-120px] h-60 w-60 rounded-full bg-purple-500/40 blur-[46px] [animation-duration:3.3s]" />
          </div>

          <div className="absolute h-[62%] w-[62%] rounded-full border border-dashed border-blue-400/25 animate-[landing-rotate-cw_55s_linear_infinite]" />

          {/* Orbit rings */}

          <div className="absolute h-[53%] w-[75%] rounded-full border border-blue-400/15 animate-[landing-orbit-one_36s_linear_infinite]" />
          <div className="absolute h-[57%] w-[73%] rounded-full border border-purple-400/15 animate-[landing-orbit-two_47s_linear_infinite]" />

          {/* Data rings */}

          <div className="landing-data-ring-one absolute left-1/2 top-1/2 h-[68%] w-[68%] rounded-full border border-dashed border-cyan-400/30 opacity-0 shadow-[0_0_22px_rgba(35,126,255,0.15)]">
            {dataDots
              .filter((dot) => dot.ring === 1)
              .map((dot) => (
                <span key={dot.id} className={cx("landing-data-dot", dotBase, dot.pos, dot.color)} />
              ))}
          </div>

          <div className="landing-data-ring-two absolute left-1/2 top-1/2 h-[58%] w-[58%] rounded-full border border-dotted border-purple-400/25 opacity-0">
            {dataDots
              .filter((dot) => dot.ring === 2)
              .map((dot) => (
                <span key={dot.id} className={cx("landing-data-dot", dotBase, dot.pos, dot.color)} />
              ))}
          </div>

          {/* ================= NETWORK ================= */}

          <div className="landing-node-network absolute inset-[5%] z-[7] origin-center">

            <svg
              viewBox="0 0 1000 1000"
              preserveAspectRatio="none"
              className="absolute inset-0 h-full w-full overflow-visible"
            >
              <defs>
                <linearGradient id="landingNetworkGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#38d8ff" />
                  <stop offset="50%" stopColor="#5f82ff" />
                  <stop offset="100%" stopColor="#c45bff" />
                </linearGradient>
              </defs>

              {networkPaths.map(([d, delay]) => (
                <path
                  key={d}
                  d={d}
                  pathLength="1"
                  className="landing-network-line"
                  style={{ animationDelay: delay }}
                />
              ))}
            </svg>

            {/* Master node */}

            <div className="landing-master-node absolute left-1/2 top-1/2 z-[8] flex h-[68px] w-[68px] items-center justify-center opacity-0">
              <div className="landing-master-core h-8 w-8 rounded-full shadow-[0_0_12px_#58e2ff,0_0_32px_rgba(66,180,255,0.9),0_0_65px_rgba(110,56,255,0.7)] [background:radial-gradient(circle_at_35%_30%,white,#74eaff_18%,#229cff_44%,#6538ef_72%,#190735)]" />

              <div className="landing-master-ring absolute h-[50px] w-[50px] rounded-full border border-cyan-300/60" />

              <div className="landing-master-ring absolute h-[68px] w-[68px] rounded-full border border-purple-400/50 [animation-delay:0.2s]" />
            </div>

            {/* Distributed nodes */}

            {nodes.map((node) => (
              <span
                key={node.id}
                style={{ animationDelay: `${node.delay}, ${node.delay}` }}
                className={cx(
                  "landing-network-node absolute z-[8] rounded-full border border-white/80 opacity-0",
                  node.outer ? "h-[11px] w-[11px]" : "h-[15px] w-[15px]",
                  node.purple
                    ? "bg-[#c871ff] shadow-[0_0_8px_#c56dff,0_0_22px_rgba(184,63,255,0.85)]"
                    : "bg-[#6addff] shadow-[0_0_8px_#66dcff,0_0_22px_rgba(45,171,255,0.9)]",
                  node.pos,
                )}
              />
            ))}
          </div>

          {/* ================= EARTH ================= */}

          <div className="landing-earth-reveal absolute left-1/2 top-[43%] z-[6] aspect-square w-[33%] opacity-0">
            <div className="landing-earth-wrapper relative h-full w-full overflow-hidden rounded-full isolate">

              <div className="landing-earth-back-glow absolute inset-[1%] z-[1] rounded-full shadow-[0_0_26px_rgba(73,197,255,0.7),0_0_80px_rgba(37,109,255,0.4),0_0_130px_rgba(133,51,255,0.12)] [background:radial-gradient(circle,rgba(0,171,255,0.2),rgba(0,92,255,0.08)_45%,transparent_72%)]" />

              <img
                src={earthImage}
                alt=""
                className="absolute left-1/2 top-1/2 z-[2] h-[119%] w-[119%] max-w-none -translate-x-1/2 -translate-y-1/2 rounded-full object-cover object-center mix-blend-screen brightness-[1.08] contrast-[1.1] saturate-[1.12] [mask-image:radial-gradient(circle_at_center,black_0%,black_70%,rgba(0,0,0,0.96)_80%,transparent_99%)] [-webkit-mask-image:radial-gradient(circle_at_center,black_0%,black_70%,rgba(0,0,0,0.96)_80%,transparent_99%)]"
              />

              <div className="pointer-events-none absolute inset-[1%] z-[3] rounded-full shadow-[inset_-18px_-20px_42px_rgba(0,0,0,0.42),inset_5px_4px_16px_rgba(112,223,255,0.24),0_0_11px_rgba(90,207,255,0.72)]" />
            </div>
          </div>

          {/* Hexagons */}

          <span className="landing-hexagon absolute left-[14%] top-[27%]" />
          <span className="landing-hexagon absolute right-[13%] top-[29%] border-purple-400/50" />
          <span className="landing-hexagon absolute bottom-[20%] left-[20%] scale-75" />
          <span className="landing-hexagon absolute bottom-[21%] right-[20%] scale-75 border-purple-400/50" />
        </div>

        {/* ================= HERO CONTENT ================= */}

        <div className="relative z-40 mt-10 flex w-full flex-col items-center px-5 text-center">

          <p className="mb-[25px] text-[clamp(17px,1.75vw,29px)] font-normal tracking-[clamp(8px,1.05vw,15px)] text-white [text-shadow:0_0_17px_rgba(255,255,255,0.42)] max-md:text-sm max-md:tracking-[6px]">
            WELCOME TO THE
          </p>

          <div className="relative flex w-full justify-center overflow-hidden">

            <h1 className="m-0 flex items-center justify-center bg-gradient-to-r from-[#5ce6ff] via-[#e9f1ff] to-[#ca5dff] bg-clip-text text-[clamp(64px,9vw,150px)] font-normal leading-[0.88] tracking-[clamp(1px,0.45vw,7px)] text-transparent [filter:drop-shadow(0_0_8px_rgba(112,198,255,0.8))] max-md:text-[clamp(42px,11vw,72px)]">
              <span>OP</span>

              <span className="mx-[0.035em] flex w-[0.58em] flex-col gap-[0.09em]">
                {[0, 1, 2].map((bar) => (
                  <span
                    key={bar}
                    className="h-[0.095em] w-full bg-gradient-to-r from-[#62e0ff] to-[#edf2ff]"
                  />
                ))}
              </span>

              <span>NWORLD</span>
            </h1>

            <div className="landing-title-light-scan pointer-events-none absolute left-[-35%] top-1/2 h-[3px] w-[40%] opacity-0 blur-[1px] shadow-[0_0_20px_rgba(115,182,255,0.8)] [background:linear-gradient(90deg,transparent,#5ed5ff,white,#c25fff,transparent)]" />
          </div>

          <div className="mt-9 text-[clamp(14px,1.25vw,20px)] leading-[1.55] text-white/70">
            <p>Build your own creative worlds with AI inspirations!</p>
            <p>Hope you enjoy the time.</p>
          </div>

          {/* Buttons */}

          <div className="relative z-[60] mt-10 flex items-center justify-center gap-7 max-md:flex-col max-md:gap-[14px]">

            <button
              type="button"
              onClick={() => navigate("/login")}
              className="group relative flex h-[66px] w-[330px] items-center justify-center gap-7 overflow-hidden rounded-full border border-cyan-200/90 bg-gradient-to-r from-[#00a9ec] via-[#406cff] to-[#b92df5] text-[15px] font-medium tracking-[1px] text-white shadow-[0_0_15px_rgba(0,197,255,0.55),0_0_36px_rgba(140,43,255,0.37)] transition-all duration-300 hover:-translate-y-1 hover:scale-[1.02] hover:shadow-[0_0_25px_rgba(0,205,255,0.82),0_0_60px_rgba(157,48,255,0.58)] max-md:h-[58px] max-md:w-[min(330px,86vw)]"
            >
              EXPLORE THE WORLD
              <span className="text-[22px] transition-transform duration-300 group-hover:translate-x-[7px]">
                →
              </span>
            </button>

            <button
              type="button"
              onClick={scrollToLearnMore}
              className="h-[66px] w-[230px] rounded-full border border-purple-500/70 bg-black/50 text-[15px] tracking-[1px] text-white backdrop-blur-md transition-all duration-300 hover:-translate-y-1 hover:border-purple-400 hover:shadow-[0_0_25px_rgba(131,50,255,0.52)] max-md:h-[55px] max-md:w-[min(230px,70vw)]"
            >
              LEARN MORE
            </button>
          </div>
        </div>

        {/* ================= SCROLL ================= */}

        <button
          type="button"
          onClick={scrollToLearnMore}
          aria-label="Scroll to learn more"
          className="absolute bottom-6 left-1/2 z-[70] -translate-x-1/2 border-0 bg-transparent max-[480px]:hidden"
        >
          <div className="flex h-[52px] w-8 justify-center rounded-[18px] border border-purple-500/80 pt-[9px] shadow-[0_0_15px_rgba(117,43,255,0.24)]">
            <span className="landing-scroll-dot h-[7px] w-1 rounded-full bg-cyan-300 shadow-[0_0_7px_#74dcff]" />
          </div>
          <span className="text-[22px] text-purple-400">⌄</span>
        </button>
      </section>

      {/* ================= LEARN MORE ================= */}

      <section
        ref={learnMoreRef}
        className="relative z-10 flex min-h-[70vh] items-center justify-center px-[30px] py-[100px] [background:radial-gradient(circle_at_center,rgba(15,43,93,0.7),rgba(2,8,22,0.97)_60%,#01040c)]"
      >
        <div className="max-w-[850px] text-center">
          <p className="text-[13px] tracking-[8px] text-[#69d8ff]">DISCOVER</p>

          <h2 className="my-[25px] bg-gradient-to-r from-[#7fe2ff] via-white to-[#c875ff] bg-clip-text text-[clamp(32px,4vw,60px)] font-normal text-transparent">
            Explore a limitless digital world.
          </h2>

          <p className="mx-auto max-w-[650px] text-[17px] leading-[1.8] text-white/65">
            Connect, discover and explore a new generation of digital experiences.
          </p>

          <button
            type="button"
            onClick={() => navigate("/login")}
            className="mt-10 rounded-full border border-cyan-300 bg-gradient-to-r from-[#008de3] to-[#8134e8] px-8 py-4 tracking-[1px] text-white transition-all duration-300 hover:-translate-y-[3px] hover:shadow-[0_0_30px_rgba(85,148,255,0.55)]"
          >
            START EXPLORING →
          </button>
        </div>
      </section>
    </main>
  </>);
}